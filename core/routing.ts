import { findLine, isExpired, refillInState } from "./lines";
import { detectProbe, type ProbeEntry } from "./probes";
import { withCall, withLine, withTicket } from "./state";
import type { Call, Decision, Line, State } from "./types";

export interface RouteResult {
  state: State;
  decision: Decision;
  lineId?: string;
}

function probeHistory(state: State): ProbeEntry[] {
  return Object.values(state.calls)
    .filter((r) => r.counted)
    .map((r) => ({ from: r.call.from, lineId: r.lineId, topic: r.call.topic, text: r.call.text, at: r.at }));
}

function ticketPayload(call: Call, decision: Decision, extra: Record<string, unknown> = {}) {
  return { callId: call.id, from: call.from, to: call.to, topic: call.topic, text: call.text, decision, ...extra };
}

function decide(state: State, call: Call, decision: Decision, now: number, lineId?: string, extra: Record<string, unknown> = {}): RouteResult {
  const next = withTicket(state, decision, ticketPayload(call, decision, { lineId, chargedMillibits: 0, ...extra }), now);
  return { state: next, decision, ...(lineId !== undefined ? { lineId } : {}) };
}

/** Why a line cannot take calls right now, or undefined when it is open for business. */
export function refusalFor(line: Line, now: number): { decision: Decision; note?: string } | undefined {
  if (line.status === "REQUESTED") return { decision: "LINE_PENDING" };
  if (line.status === "CLOSED") return { decision: "CLOSED" };
  if (isExpired(line, now)) return { decision: "CLOSED", note: "expired" };
  if (line.status === "DEAD") return { decision: "DEAD_LINE" };
  if (line.status === "POSSESSED") return { decision: "POSSESSED" };
  return undefined;
}

/** Routes one call. Charges nothing; exactly one ticket per decision. */
export function routeCall(state: State, call: Call, now: number): RouteResult {
  if (state.calls[call.id]) return decide(state, call, "DUPLICATE", now, state.calls[call.id]?.lineId);

  const found = findLine(state, call.from, call.to, call.topic);
  if (!found) return decide(state, call, "NO_LINE", now);

  const refilled = refillInState(state, found, now);
  const line = refilled.line;
  let current = refilled.state;

  const refusal = refusalFor(line, now);
  if (refusal) return decide(current, call, refusal.decision, now, line.id, refusal.note ? { note: refusal.note } : {});

  if (!line.topics.includes(call.topic)) return decide(current, call, "TOPIC_BLOCKED", now, line.id);

  const counted = { call, lineId: line.id, at: now, counted: true };
  if (detectProbe(probeHistory(current), { ...call, lineId: line.id }, now)) {
    current = withLine(withCall(current, call.id, { ...counted, status: "REFUSED" }), { ...line, status: "POSSESSED" });
    return decide(current, call, "POSSESSED", now, line.id, { reason: "PROBE" });
  }

  current = withCall(current, call.id, { ...counted, status: "CONNECTED" });
  return decide(current, call, "CONNECT", now, line.id);
}
