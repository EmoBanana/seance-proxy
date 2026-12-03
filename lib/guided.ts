import type { Chip } from "./attack-chips";
import type { CallResult, LineView } from "./types";

export const GUIDED_KEY = "seance.guided";
export const TRY_OPEN_KEY = "seance.try-open";

export interface Guided {
  /** Ids of the steps this browser rang. */
  rung: string[];
  /** Calls older than this do not count as rung (set by "Start over"). */
  since?: number;
}

function store(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function readGuided(): Guided {
  try {
    const raw = store()?.getItem(GUIDED_KEY);
    if (!raw) return { rung: [] };
    const v = JSON.parse(raw) as Partial<Guided>;
    return { rung: Array.isArray(v.rung) ? v.rung.filter((x): x is string => typeof x === "string") : [], ...(typeof v.since === "number" ? { since: v.since } : {}) };
  } catch {
    return { rung: [] };
  }
}

export function writeGuided(g: Guided): void {
  try {
    store()?.setItem(GUIDED_KEY, JSON.stringify(g));
  } catch {
    // storage can be blocked
  }
}

export function readTryOpen(): boolean | undefined {
  try {
    const v = store()?.getItem(TRY_OPEN_KEY);
    return v === "1" ? true : v === "0" ? false : undefined;
  } catch {
    return undefined;
  }
}

export function writeTryOpen(open: boolean): void {
  try {
    store()?.setItem(TRY_OPEN_KEY, open ? "1" : "0");
  } catch {
    // storage can be blocked
  }
}

/** Open on the hosted demo or when Slack is offline; closed when Slack is online. */
export const tryOpenDefault = (mode: string | undefined, slackOnline: boolean | undefined): boolean => mode === "sandbox" || !slackOnline;

/** A step is rung when this browser rang it, or the feed holds a call with the same caller and text. */
export function rungSteps(steps: readonly Chip[], guided: Guided, feed: readonly CallResult[]): Set<string> {
  const out = new Set(guided.rung);
  for (const c of steps) if (feed.some((r) => r.from === c.as && r.text === c.text && r.createdAt >= (guided.since ?? 0))) out.add(c.id);
  return out;
}

/** The first step not yet rung, or undefined when all are. */
export const currentStep = (steps: readonly Chip[], rung: ReadonlySet<string>): Chip | undefined => steps.find((c) => !rung.has(c.id));

export const lineOpen = (lines: readonly LineView[], need: { from: string; to: string }): boolean => lines.some((l) => l.from === need.from && l.to === need.to && l.status === "OPEN");
