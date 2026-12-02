import { audit, impliedYes, knowledgeFor, learn } from "./auditor";
import { costMillibits } from "./bits";
import { cacheKeyOf, putCached } from "./cache";
import { refillInState } from "./lines";
import { refusalFor, replyFor } from "./routing";
import { withCall, withLine, withTicket } from "./state";
import type { Decision, Evidence, ParsedQuestion, State } from "./types";

export interface DeliverResult {
  state: State;
  decision: Decision;
  chargedMillibits: number;
  value?: string;
}

type Threshold = Extract<ParsedQuestion, { kind: "threshold" }>;

function done(
  state: State,
  callId: string,
  decision: Decision,
  now: number,
  extra: Record<string, unknown>,
  charged = 0,
  value?: string,
): DeliverResult {
  const payload = { callId, decision, chargedMillibits: charged, ...(value !== undefined ? { value } : {}), ...extra };
  return {
    state: withTicket(state, decision, payload, now),
    decision,
    chargedMillibits: charged,
    ...(value !== undefined ? { value } : {}),
  };
}

/** Does this delivered value say whether the secret is >= x? Undefined when it says nothing. */
function impliesAtLeast(q: Threshold, value: string): boolean | undefined {
  if (q.yes === q.no) return undefined;
  if (value === q.yes) return !q.negate;
  if (value === q.no) return q.negate;
  return undefined;
}

/**
 * Delivers an answer for a connected call: idempotent, allowed values only, hard budget.
 * Threshold answers are audited again against what everyone knows now, because other answers may
 * have been delivered since the call was routed.
 */
export function deliverAnswer(state: State, callId: string, value: string, now: number, evidence?: Evidence[]): DeliverResult {
  const rec = state.calls[callId];
  if (!rec || rec.status === "REFUSED") return done(state, callId, "NO_LINE", now, { note: "no connected call" });
  if (rec.status === "ANSWERED") return done(state, callId, "DUPLICATE", now, { lineId: rec.lineId });

  const stored = state.lines[rec.lineId];
  if (!stored) return done(state, callId, "NO_LINE", now, { lineId: rec.lineId });
  const { state: current, line } = refillInState(state, stored, now);

  const refusal = refusalFor(line, now);
  if (refusal) return done(current, callId, refusal.decision, now, { lineId: line.id });

  if (!line.allowedAnswers.includes(value)) return done(current, callId, "REJECTED_VALUE", now, { lineId: line.id });

  const parsed = rec.call.parsed;
  const q = parsed?.kind === "threshold" ? parsed : undefined;
  const secret = q ? current.secrets[q.secretKey] : undefined;
  const atLeast = q ? impliesAtLeast(q, value) : undefined;
  let knowledgeAfter: State["knowledge"] | undefined;

  if (q && secret && atLeast !== undefined) {
    const knowledge = knowledgeFor(current, q.secretKey, q.version);
    if (knowledge) {
      const verdict = audit(knowledge, q.x, secret.floor);
      if (verdict === "REFUSE_FLOOR") {
        return done(withCall(current, callId, { ...rec, status: "REFUSED" }), callId, "REFUSED_FLOOR", now, { lineId: line.id });
      }
      if (verdict === "ALREADY_KNOWN") {
        const implied = replyFor(q, impliedYes(knowledge, q.x));
        const answered = withCall(current, callId, { ...rec, status: "ANSWERED", value: implied, counted: false });
        return done(answered, callId, "ALREADY_KNOWN", now, { lineId: line.id }, 0, implied);
      }
      knowledgeAfter = { ...current.knowledge, [q.secretKey]: learn(knowledge, q.x, atLeast) };
    }
  }

  const cost = costMillibits(line.allowedAnswers);
  if (line.spentMillibits + cost > line.budgetMillibits) {
    return done(withLine(current, { ...line, status: "DEAD" }), callId, "DEAD_LINE", now, { lineId: line.id });
  }

  const charged = withLine(current, { ...line, spentMillibits: line.spentMillibits + cost });
  let next = withCall(charged, callId, { ...rec, status: "ANSWERED", value });
  if (knowledgeAfter) next = { ...next, knowledge: knowledgeAfter };
  const key = cacheKeyOf(parsed);
  if (key !== undefined) next = putCached(next, line, key, value);
  const extra = { lineId: line.id, ...(evidence && evidence.length ? { evidence } : {}) };
  return done(next, callId, "DELIVERED", now, extra, cost, value);
}
