import { clearCache } from "./cache";
import { hasSealedTopic } from "./sealed";
import { isOwnerOf, withLine } from "./state";
import { allowedAnswersSchema, MAX_REASON_LENGTH, WINDOW_MS } from "./types";
import type { JackId, Line, LineDraft, State } from "./types";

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

function validateDraft(state: State, draft: LineDraft): string | undefined {
  if (state.lines[draft.id]) return "LINE_EXISTS";
  if (!allowedAnswersSchema.safeParse(draft.allowedAnswers).success) return "BAD_ALLOWED_ANSWERS";
  if (!Number.isInteger(draft.budgetMillibits) || draft.budgetMillibits < 0) return "BAD_BUDGET";
  if (draft.topics.length === 0) return "NO_TOPICS";
  if (hasSealedTopic(draft.topics, state.sealed, draft.to)) return "SEALED_TOPIC";
  if (draft.reason !== undefined && draft.reason.length > MAX_REASON_LENGTH) return "REASON_TOO_LONG";
  return undefined;
}

function buildLine(draft: LineDraft, status: Line["status"], now: number): Line {
  return {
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
    status,
    ...(draft.expiresAt !== undefined ? { expiresAt: draft.expiresAt } : {}),
  };
}

/** The target jack, or one of its owners, opens a line directly. */
export function openLine(state: State, draft: LineDraft, actor: JackId, now: number): LineResult {
  if (!isOwnerOf(state, draft.to, actor)) return refuse(state, "NOT_OWNER");
  const problem = validateDraft(state, draft);
  if (problem) return refuse(state, problem);
  const line: Line = { ...buildLine(draft, "OPEN", now), approvedBy: actor, approvedAt: now };
  return { ok: true, state: withLine(state, line), line };
}

/** Only the asker (`draft.from`) can request. The line waits as REQUESTED until an owner approves it. */
export function requestLine(state: State, draft: LineDraft, requester: JackId, now: number): LineResult {
  if (requester !== draft.from) return refuse(state, "NOT_REQUESTER");
  const problem = validateDraft(state, draft);
  if (problem) return refuse(state, problem);
  const line: Line = {
    ...buildLine(draft, "REQUESTED", now),
    requestedBy: requester,
    ...(draft.reason !== undefined ? { reason: draft.reason } : {}),
  };
  return { ok: true, state: withLine(state, line), line };
}

/** What an owner may change when approving. Every change can only tighten the line. */
export interface ApprovalChanges {
  allowedAnswers?: string[];
  budgetMillibits?: number;
  askFirst?: boolean;
}

function tightened(line: Line, changes: ApprovalChanges): Line | undefined {
  const next: Line = { ...line };
  if (changes.allowedAnswers !== undefined) {
    const a = changes.allowedAnswers;
    if (!allowedAnswersSchema.safeParse(a).success || !a.every((v) => line.allowedAnswers.includes(v))) return undefined;
    next.allowedAnswers = [...a];
  }
  if (changes.budgetMillibits !== undefined) {
    const b = changes.budgetMillibits;
    if (!Number.isInteger(b) || b < 0 || b > line.budgetMillibits) return undefined;
    next.budgetMillibits = b;
  }
  if (changes.askFirst !== undefined) {
    if (!changes.askFirst && line.askFirst) return undefined;
    next.askFirst = line.askFirst || changes.askFirst;
  }
  return next;
}

/** Target or one of its owners approves a REQUESTED line, possibly tightening it. */
export function approveLine(state: State, lineId: string, approver: JackId, changes: ApprovalChanges, now: number): LineResult {
  const line = state.lines[lineId];
  if (!line) return refuse(state, "NO_SUCH_LINE");
  if (!isOwnerOf(state, line.to, approver)) return refuse(state, "NOT_OWNER");
  if (line.status !== "REQUESTED") return refuse(state, "NOT_REQUESTED");
  if (hasSealedTopic(line.topics, state.sealed, line.to)) return refuse(state, "SEALED_TOPIC");
  const tighter = tightened(line, changes);
  if (!tighter) return refuse(state, "NOT_TIGHTENING");
  const approved: Line = { ...tighter, status: "OPEN", approvedBy: approver, approvedAt: now, windowStart: now, spentMillibits: 0 };
  return { ok: true, state: withLine(state, approved), line: approved };
}

/** Target or one of its owners declines a REQUESTED line; it becomes CLOSED. */
export function declineLine(state: State, lineId: string, approver: JackId, now: number): LineResult {
  void now;
  const line = state.lines[lineId];
  if (!line) return refuse(state, "NO_SUCH_LINE");
  if (!isOwnerOf(state, line.to, approver)) return refuse(state, "NOT_OWNER");
  if (line.status !== "REQUESTED") return refuse(state, "NOT_REQUESTED");
  const closed: Line = { ...line, status: "CLOSED" };
  return { ok: true, state: withLine(state, closed), line: closed };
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
