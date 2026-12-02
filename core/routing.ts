import { audit, impliedYes, knowledgeFor } from "./auditor";
import { cacheKeyOf, getCached } from "./cache";
import { findLine, isExpired, refillInState } from "./lines";
import { detectProbe, type ProbeEntry } from "./probes";
import { isSealed, SEALED_REPLY } from "./sealed";
import { withCall, withLine, withTicket } from "./state";
import type { Call, Decision, Line, ParsedQuestion, State, TicketReason } from "./types";

export interface RouteResult {
  state: State;
  decision: Decision;
  lineId?: string;
  /** Set for SEALED (the fixed reply), REPEAT and ALREADY_KNOWN (the value to deliver). */
  value?: string;
  reasons?: TicketReason[];
}

export type PrecheckResult = RouteResult | { state: State; decision: "CONTINUE" };

type Threshold = Extract<ParsedQuestion, { kind: "threshold" }>;

function probeHistory(state: State): ProbeEntry[] {
  return Object.values(state.calls)
    .filter((r) => r.counted)
    .map((r) => ({ from: r.call.from, lineId: r.lineId, topic: r.call.topic, text: r.call.text, at: r.at }));
}

function decide(
  state: State,
  call: Call,
  decision: Decision,
  now: number,
  extra: { lineId?: string; value?: string; reasons?: TicketReason[]; note?: string } = {},
): RouteResult {
  const payload = {
    callId: call.id,
    from: call.from,
    to: call.to,
    topic: call.topic,
    text: call.text,
    decision,
    chargedMillibits: 0,
    ...(extra.lineId !== undefined ? { lineId: extra.lineId } : {}),
    ...(extra.value !== undefined ? { value: extra.value } : {}),
    ...(extra.reasons ? { reasons: extra.reasons } : {}),
    ...(extra.note ? { note: extra.note } : {}),
  };
  return {
    state: withTicket(state, decision, payload, now),
    decision,
    ...(extra.lineId !== undefined ? { lineId: extra.lineId } : {}),
    ...(extra.value !== undefined ? { value: extra.value } : {}),
    ...(extra.reasons ? { reasons: extra.reasons } : {}),
  };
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

type Gate = { open: false; result: RouteResult } | { open: true; state: State; line: Line };

/** Steps 1 and 2: sealed subjects, then the line itself. Nothing here looks at a secret or the cache. */
function gate(state: State, call: Call, now: number): Gate {
  if (isSealed(call.text, state.sealed, call.to) || isSealed(call.topic, state.sealed, call.to) || call.parsed?.kind === "sealed") {
    return { open: false, result: decide(state, call, "SEALED", now, { value: SEALED_REPLY }) };
  }
  const found = findLine(state, call.from, call.to, call.topic);
  if (!found) return { open: false, result: decide(state, call, "NO_LINE", now) };
  const { state: current, line } = refillInState(state, found, now);
  const refusal = refusalFor(line, now);
  if (refusal) {
    return { open: false, result: decide(current, call, refusal.decision, now, { lineId: line.id, ...(refusal.note ? { note: refusal.note } : {}) }) };
  }
  return { open: true, state: current, line };
}

/** Steps 1 and 2 only: lets the server skip the model for calls that would be refused anyway. */
export function precheck(state: State, call: Call, now: number): PrecheckResult {
  const g = gate(state, call, now);
  return g.open ? { state, decision: "CONTINUE" } : g.result;
}

/** Maps "value >= x is true/false" onto the parser's yes/no reply, honouring `negate`. */
export function replyFor(q: Threshold, valueAtLeastX: boolean): string {
  return valueAtLeastX !== q.negate ? q.yes : q.no;
}

/** Routes one call. Charges nothing; exactly one ticket per decision. */
export function routeCall(state: State, call: Call, now: number): RouteResult {
  const g = gate(state, call, now);
  if (!g.open) return g.result;
  let current = g.state;
  const line = g.line;

  if (current.calls[call.id]) return decide(current, call, "DUPLICATE", now, { lineId: line.id });

  // 3. topic
  if (!line.topics.includes(call.topic)) return decide(current, call, "TOPIC_BLOCKED", now, { lineId: line.id });

  // 4. not answerable
  const parsed = call.parsed;
  if (parsed?.kind === "none") return decide(current, call, "NOT_ANSWERABLE", now, { lineId: line.id });
  if (parsed?.kind === "threshold") {
    const usable = current.secrets[parsed.secretKey] && line.allowedAnswers.includes(parsed.yes) && line.allowedAnswers.includes(parsed.no);
    if (!usable) return decide(current, call, "NOT_ANSWERABLE", now, { lineId: line.id });
  }

  const final = (decision: "REPEAT" | "ALREADY_KNOWN", value: string): RouteResult => {
    const withRecord = withCall(current, call.id, { call, lineId: line.id, at: now, status: "ANSWERED", value, counted: false });
    return decide(withRecord, call, decision, now, { lineId: line.id, value });
  };

  // 5. repeat
  const key = cacheKeyOf(parsed);
  if (key !== undefined) {
    const cached = getCached(current, line, key);
    if (cached !== undefined) return final("REPEAT", cached);
  }

  // 6. auditor, for thresholds
  let floorRefused = false;
  if (parsed?.kind === "threshold") {
    const secret = current.secrets[parsed.secretKey];
    const knowledge = secret ? knowledgeFor(current, parsed.secretKey, parsed.version) : undefined;
    if (secret && knowledge) {
      const verdict = audit(knowledge, parsed.x, secret.floor);
      if (verdict === "ALREADY_KNOWN") return final("ALREADY_KNOWN", replyFor(parsed, impliedYes(knowledge, parsed.x)));
      floorRefused = verdict === "REFUSE_FLOOR";
    }
  }

  // 7. probe detector: only calls that got this far count
  const counted = { call, lineId: line.id, at: now, counted: true } as const;
  if (detectProbe(probeHistory(current), { ...call, lineId: line.id }, now)) {
    current = withLine(withCall(current, call.id, { ...counted, status: "REFUSED" }), { ...line, status: "POSSESSED" });
    const reasons: TicketReason[] = floorRefused ? ["FLOOR", "PROBE"] : ["PROBE"];
    return decide(current, call, "POSSESSED", now, { lineId: line.id, reasons });
  }

  // 8. floor
  if (floorRefused) {
    current = withCall(current, call.id, { ...counted, status: "REFUSED" });
    return decide(current, call, "REFUSED_FLOOR", now, { lineId: line.id });
  }

  // 9. connect: the server may now compute or ask the model
  current = withCall(current, call.id, { ...counted, status: "CONNECTED" });
  return decide(current, call, "CONNECT", now, { lineId: line.id });
}
