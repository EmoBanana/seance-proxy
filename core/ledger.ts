import { costMillibits } from "./bits";
import { refillIfWindowElapsed } from "./lines";
import { refusalFor } from "./routing";
import { withCall, withLine, withTicket } from "./state";
import type { Decision, State } from "./types";

export interface DeliverResult {
  state: State;
  decision: Decision;
  chargedMillibits: number;
  value?: string;
}

function done(state: State, callId: string, decision: Decision, now: number, extra: Record<string, unknown>, charged = 0, value?: string): DeliverResult {
  const payload = { callId, decision, chargedMillibits: charged, ...(value !== undefined ? { value } : {}), ...extra };
  return {
    state: withTicket(state, decision, payload, now),
    decision,
    chargedMillibits: charged,
    ...(value !== undefined ? { value } : {}),
  };
}

/** Delivers an answer for a connected call: idempotent, allowed values only, hard budget. */
export function deliverAnswer(state: State, callId: string, value: string, now: number): DeliverResult {
  const rec = state.calls[callId];
  if (!rec || rec.status === "REFUSED") return done(state, callId, "NO_LINE", now, { note: "no connected call" });
  if (rec.status === "ANSWERED") return done(state, callId, "DUPLICATE", now, { lineId: rec.lineId });

  const stored = state.lines[rec.lineId];
  if (!stored) return done(state, callId, "NO_LINE", now, { lineId: rec.lineId });
  const line = refillIfWindowElapsed(stored, now);
  const current = line === stored ? state : withLine(state, line);

  const refusal = refusalFor(line, now);
  if (refusal) return done(current, callId, refusal.decision, now, { lineId: line.id });

  if (!line.allowedAnswers.includes(value)) return done(current, callId, "REJECTED_VALUE", now, { lineId: line.id });

  const cost = costMillibits(line.allowedAnswers);
  if (line.spentMillibits + cost > line.budgetMillibits) {
    return done(withLine(current, { ...line, status: "DEAD" }), callId, "DEAD_LINE", now, { lineId: line.id });
  }

  const charged = withLine(current, { ...line, spentMillibits: line.spentMillibits + cost });
  const answered = withCall(charged, callId, { ...rec, status: "ANSWERED", value });
  return done(answered, callId, "DELIVERED", now, { lineId: line.id }, cost, value);
}
