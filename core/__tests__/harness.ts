import { deliverAnswer } from "../ledger";
import { closeLine, isExpired, openLine, releaseLine } from "../lines";
import { routeCall } from "../routing";
import { emptyState, WINDOW_MS } from "../types";
import type { Decision, Line, State } from "../types";
import type { Op } from "./arbitraries";

export const START = 1_000_000_000_000;

/** True when a line cannot deliver at `now`: not open for business, expired, or dead inside its window. */
export function cannotDeliver(line: Line, now: number): boolean {
  if (line.status === "CLOSED" || line.status === "POSSESSED" || line.status === "REQUESTED") return true;
  if (isExpired(line, now)) return true;
  return line.status === "DEAD" && now - line.windowStart < WINDOW_MS;
}

export interface Step {
  op: Op;
  now: number;
  before: State;
  after: State;
  decision?: Decision;
  charged?: number;
  value?: string;
  callId?: string;
}

/** Plays an operation sequence against the engine and records every step. */
export function runOps(ops: readonly Op[], initial: State = emptyState(), start = START): { state: State; steps: Step[]; now: number } {
  let state = initial;
  let now = start;
  const steps: Step[] = [];
  for (const op of ops) {
    const before = state;
    let step: Step = { op, now, before, after: before };
    switch (op.kind) {
      case "open": {
        const r = openLine(state, op.draft, op.asOwner ? op.draft.to : op.other, now);
        state = r.state;
        break;
      }
      case "call": {
        const r = routeCall(state, op.call, now);
        state = r.state;
        step = { ...step, decision: r.decision, callId: op.call.id };
        break;
      }
      case "answer": {
        const ids = Object.keys(state.calls);
        const callId = ids.length ? (ids[op.callIndex % ids.length] as string) : `missing-${op.callIndex}`;
        const line = ids.length ? state.lines[state.calls[callId]?.lineId ?? ""] : undefined;
        const allowed = line?.allowedAnswers ?? [];
        const value = op.pick >= 0 && allowed.length ? (allowed[op.pick % allowed.length] as string) : op.junk;
        const r = deliverAnswer(state, callId, value, now);
        state = r.state;
        step = { ...step, decision: r.decision, charged: r.chargedMillibits, value, callId };
        break;
      }
      case "advance":
        now += op.ms;
        break;
      case "close": {
        const ids = Object.keys(state.lines);
        if (ids.length) state = closeLine(state, ids[op.lineIndex % ids.length] as string).state;
        break;
      }
      case "release": {
        const ids = Object.keys(state.lines);
        if (ids.length) state = releaseLine(state, ids[op.lineIndex % ids.length] as string, now).state;
        break;
      }
    }
    step.after = state;
    steps.push(step);
  }
  return { state, steps, now };
}
