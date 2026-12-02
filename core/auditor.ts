import { isOwnerOf, withTicket } from "./state";
import type { Knowledge, Secret, State } from "./types";

export type AuditVerdict = "ANSWER" | "ALREADY_KNOWN" | "REFUSE_FLOOR";

/**
 * What anyone could still believe about a secret: the stored knowledge, or the declared range
 * when there is none or the data version changed (a changed value starts sealed again).
 * Undefined when the secret is not declared.
 */
export function knowledgeFor(state: State, secretKey: string, version: string): Knowledge | undefined {
  const secret = state.secrets[secretKey];
  if (!secret) return undefined;
  const stored = state.knowledge[secretKey];
  if (stored && stored.version === version) return stored;
  return { key: secretKey, lo: secret.lo, hi: secret.hi, version };
}

/**
 * Decides a threshold question "is the value >= x?" from what is already known and the floor.
 * It takes no true value: a refusal must not depend on the secret.
 */
export function audit(knowledge: Pick<Knowledge, "lo" | "hi">, x: number, floor: number): AuditVerdict {
  if (!Number.isInteger(x)) return "REFUSE_FLOOR";
  const { lo, hi } = knowledge;
  if (x <= lo || x > hi) return "ALREADY_KNOWN";
  // yes leaves [x, hi]; no leaves [lo, x - 1].
  if (hi - x + 1 < floor || x - lo < floor) return "REFUSE_FLOOR";
  return "ANSWER";
}

/** The implied reply to "is the value >= x?" when audit says ALREADY_KNOWN (true means yes). */
export function impliedYes(knowledge: Pick<Knowledge, "lo" | "hi">, x: number): boolean {
  return x <= knowledge.lo;
}

/** Narrows knowledge after a delivered answer: yes sets lo = x, no sets hi = x - 1. */
export function learn(knowledge: Knowledge, x: number, isYes: boolean): Knowledge {
  const next = isYes ? { ...knowledge, lo: Math.max(knowledge.lo, x) } : { ...knowledge, hi: Math.min(knowledge.hi, x - 1) };
  return next.lo > next.hi ? knowledge : next;
}

const size = (lo: number, hi: number) => hi - lo + 1;

/** floor(1000 * log2(declared size / current size)). */
export function revealedMillibits(secret: Secret, knowledge: Pick<Knowledge, "lo" | "hi">): number {
  return Math.floor(1000 * Math.log2(size(secret.lo, secret.hi) / size(knowledge.lo, knowledge.hi)));
}

/** The most the auditor can ever let out: log2(declared size / floor), in millibits. */
export function maxRevealedMillibits(secret: Secret): number {
  return Math.floor(1000 * Math.log2(size(secret.lo, secret.hi) / secret.floor));
}

export type ResealResult =
  | { ok: true; state: State; decision: "RESEALED" }
  | { ok: false; state: State; reason: string };

/** Owner only. Forgets what has been revealed and logs a RESEALED ticket. */
export function reseal(state: State, key: string, actor: string, now: number): ResealResult {
  const secret = state.secrets[key];
  if (!secret) return { ok: false, state, reason: "NO_SUCH_SECRET" };
  if (!isOwnerOf(state, secret.owner, actor)) return { ok: false, state, reason: "NOT_OWNER" };
  const { [key]: _forgotten, ...knowledge } = state.knowledge;
  const next = withTicket({ ...state, knowledge }, "RESEALED", { key, actor, decision: "RESEALED", chargedMillibits: 0 }, now);
  return { ok: true, state: next, decision: "RESEALED" };
}
