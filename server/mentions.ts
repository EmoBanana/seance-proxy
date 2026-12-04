import type { CallSource, Person, Settings } from "./types";

export interface MentionContext {
  people: readonly Person[];
  settings: Pick<Settings, "slackUsers">;
  source: CallSource;
  /** The caller never targets themself. */
  caller: string;
}

export interface Targets {
  /** Jacks in order of first mention, without duplicates. */
  targets: string[];
}

/** Slack tags people as `<@U…>`; the web and MCP callers tag them by plain `@name`. */
const namesPeople = (source: CallSource): boolean => source !== "slack";

/** What a caller could tag, for the "no known target" reply. */
export function knownTargets(ctx: Pick<MentionContext, "people" | "source" | "caller">): string[] {
  const out: string[] = [];
  for (const p of ctx.people) {
    if (p.jack === ctx.caller) continue;
    if (p.kind === "team") out.push(p.tags?.[0] ?? p.jack);
    else if (namesPeople(ctx.source)) out.push(p.jack);
  }
  return out;
}

/**
 * Finds who a message is for: Slack user mentions `<@U…>` (through people.json and settings), team tags like `@finops`,
 * and plain `@name` for people from the web and MCP. One entry per target, in the order they appear.
 */
export function findTargets(text: string, ctx: MentionContext): Targets {
  const found: Array<{ at: number; jack: string }> = [];

  const slackIds = new Map<string, string>();
  for (const p of ctx.people) if (p.slackUserId) slackIds.set(p.slackUserId, p.jack);
  for (const [id, jack] of Object.entries(ctx.settings.slackUsers)) slackIds.set(id, jack);
  for (const m of text.matchAll(/<@([A-Z0-9]+)(?:\|[^>]*)?>/g)) {
    const jack = slackIds.get(m[1] as string);
    if (jack && ctx.people.some((p) => p.jack === jack)) found.push({ at: m.index ?? 0, jack });
  }

  const stripped = text.replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/g, (s) => " ".repeat(s.length));
  for (const m of stripped.matchAll(/(?<![\w@<])@([A-Za-z][\w-]*)/g)) {
    const tag = `@${(m[1] as string).toLowerCase()}`;
    const team = ctx.people.find((p) => p.kind === "team" && (p.jack === tag || p.tags?.some((t) => t.toLowerCase() === tag)));
    const person =
      namesPeople(ctx.source) ? ctx.people.find((p) => p.kind === "person" && (p.jack === tag || `@${p.name.toLowerCase()}` === tag)) : undefined;
    const hit = team ?? person;
    if (hit) found.push({ at: m.index ?? 0, jack: hit.jack });
  }

  const seen = new Set<string>();
  const targets: string[] = [];
  for (const f of found.sort((a, b) => a.at - b.at)) {
    if (f.jack === ctx.caller || seen.has(f.jack)) continue;
    seen.add(f.jack);
    targets.push(f.jack);
  }
  return { targets };
}

/** The question without the mentions, for the parser and the juror. */
export function stripMentions(text: string): string {
  return text
    .replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/g, " ")
    .replace(/(?<![\w@<])@[A-Za-z][\w-]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
