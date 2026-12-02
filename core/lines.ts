import { clearCache } from "./cache";
import { allowedAnswersSchema, WINDOW_MS } from "./types";
import type { Line, LineDraft, State } from "./types";

export type LineResult =
  | { ok: true; state: State; line: Line }
  | { ok: false; state: State; reason: string };

export function isExpired(line: Line, now: number): boolean {
  return line.expiresAt !== undefined && now >= line.expiresAt;
}

/**
 * The line a call travels on: among lines from -> to, prefer an OPEN line that carries the topic,
 * then any line that carries it, then any line at all (so the topic can be refused).
 */
export function findLine(state: State, from: string, to: string, topic: string): Line | undefined {
  const mine = Object.values(state.lines).filter((l) => l.from === from && l.to === to);
  const rank = (l: Line) => (l.topics.includes(topic) ? (l.status === "OPEN" ? 0 : 1) : 2);
  return mine.sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1))[0];
}

/** Starts a new budget window when one or more whole windows have passed. POSSESSED stays POSSESSED. */
export function refillIfWindowElapsed(line: Line, now: number): Line {
  const elapsed = now - line.windowStart;
  if (elapsed < WINDOW_MS) return line;
  const windows = Math.floor(elapsed / WINDOW_MS);
  return {
    ...line,
    windowStart: line.windowStart + windows * WINDOW_MS,
    spentMillibits: 0,
    status: line.status === "DEAD" ? "OPEN" : line.status,
  };
}

/** Refills one stored line for `now`; when a new window starts, its repeat cache is cleared too. */
export function refillInState(state: State, line: Line, now: number): { state: State; line: Line } {
  const refilled = refillIfWindowElapsed(line, now);
  if (refilled === line) return { state, line };
  return { state: clearCache(withLine(state, refilled), line.id), line: refilled };
}

const refuse = (state: State, reason: string): LineResult => ({ ok: false, state, reason });

function withLine(state: State, line: Line): State {
  return { ...state, lines: { ...state.lines, [line.id]: line } };
}

export function openLine(state: State, draft: LineDraft, now: number): LineResult {
  if (state.lines[draft.id]) return refuse(state, "LINE_EXISTS");
  if (!allowedAnswersSchema.safeParse(draft.allowedAnswers).success) return refuse(state, "BAD_ALLOWED_ANSWERS");
  if (!Number.isInteger(draft.budgetMillibits) || draft.budgetMillibits < 0) return refuse(state, "BAD_BUDGET");
  if (draft.topics.length === 0) return refuse(state, "NO_TOPICS");
  const line: Line = {
    id: draft.id,
    from: draft.from,
    to: draft.to,
    topics: [...draft.topics],
    allowedAnswers: [...draft.allowedAnswers],
    budgetMillibits: draft.budgetMillibits,
    windowStart: now,
    windowDays: 7,
    spentMillibits: 0,
    askFirst: draft.askFirst ?? false,
    status: "OPEN",
    ...(draft.expiresAt !== undefined ? { expiresAt: draft.expiresAt } : {}),
  };
  return { ok: true, state: withLine(state, line), line };
}

export function closeLine(state: State, lineId: string): LineResult {
  const line = state.lines[lineId];
  if (!line) return refuse(state, "NO_SUCH_LINE");
  const closed: Line = { ...line, status: "CLOSED" };
  return { ok: true, state: withLine(state, closed), line: closed };
}

/** Clears DEAD or POSSESSED and starts a new window. Other statuses are not released. */
export function releaseLine(state: State, lineId: string, now: number): LineResult {
  const line = state.lines[lineId];
  if (!line) return refuse(state, "NO_SUCH_LINE");
  if (line.status !== "DEAD" && line.status !== "POSSESSED") return refuse(state, "NOT_RELEASABLE");
  const released: Line = { ...line, status: "OPEN", spentMillibits: 0, windowStart: now };
  return { ok: true, state: clearCache(withLine(state, released), lineId), line: released };
}
