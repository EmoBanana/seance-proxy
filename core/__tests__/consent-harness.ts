import { deliverAnswer } from "../ledger";
import { approveLine, declineLine, openLine, requestLine } from "../lines";
import { routeCall } from "../routing";
import { emptyState } from "../types";
import type { Decision, State } from "../types";
import { CONSENT_SEALED, type COp } from "./arbitraries";
import { START } from "./harness";

export interface CStep {
  op: COp;
  now: number;
  before: State;
  after: State;
  ok?: boolean;
  decision?: Decision;
  charged?: number;
  callId?: string;
}

export function consentWorld(): State {
  return {
    ...emptyState(),
    jacks: {
      "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops", "@cfo"] },
      "@secops": { id: "@secops", name: "SecOps", kind: "team", owners: ["@secops"] },
    },
    sealed: { everyone: [...CONSENT_SEALED.everyone], byJack: { ...CONSENT_SEALED.byJack } },
  };
}

export function runConsent(ops: readonly COp[]): { state: State; steps: CStep[] } {
  let state = consentWorld();
  let now = START;
  const steps: CStep[] = [];
  for (const op of ops) {
    const before = state;
    const step: CStep = { op, now, before, after: before };
    const lineIds = Object.keys(state.lines);
    switch (op.kind) {
      case "request": {
        const r = requestLine(state, op.draft, op.asOwnRequester ? op.draft.from : op.requester, now);
        state = r.state;
        step.ok = r.ok;
        break;
      }
      case "approve": {
        const id = lineIds.length ? (lineIds[op.pick % lineIds.length] as string) : "missing";
        const line = state.lines[id];
        const keep = line ? line.allowedAnswers.slice(0, Math.max(op.changes.keep, 0) || line.allowedAnswers.length) : [];
        const r = approveLine(state, id, op.approver, { allowedAnswers: keep, ...(op.changes.budget !== undefined ? { budgetMillibits: op.changes.budget } : {}), ...(op.changes.askFirst !== undefined ? { askFirst: op.changes.askFirst } : {}) }, now);
        state = r.state;
        step.ok = r.ok;
        break;
      }
      case "decline": {
        const id = lineIds.length ? (lineIds[op.pick % lineIds.length] as string) : "missing";
        const r = declineLine(state, id, op.approver, now);
        state = r.state;
        step.ok = r.ok;
        break;
      }
      case "open": {
        const r = openLine(state, op.draft, op.actor, now);
        state = r.state;
        step.ok = r.ok;
        break;
      }
      case "call": {
        const r = routeCall(state, op.call, now);
        state = r.state;
        step.decision = r.decision;
        step.callId = op.call.id;
        break;
      }
      case "answer": {
        const ids = Object.keys(state.calls);
        if (!ids.length) break;
        const callId = ids[op.pick % ids.length] as string;
        const line = state.lines[state.calls[callId]?.lineId ?? ""];
        const value = line && op.pick % 4 !== 0 ? (line.allowedAnswers[op.pick % line.allowedAnswers.length] as string) : op.junk;
        const r = deliverAnswer(state, callId, value, now);
        state = r.state;
        step.decision = r.decision;
        step.charged = r.chargedMillibits;
        step.callId = callId;
        break;
      }
      case "advance":
        now += op.ms;
        break;
    }
    step.after = state;
    steps.push(step);
  }
  return { state, steps };
}
