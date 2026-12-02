import { deliverAnswer } from "../ledger";
import { approveLine, releaseLine, requestLine } from "../lines";
import { reseal } from "../auditor";
import { replyFor, routeCall } from "../routing";
import { emptyState } from "../types";
import type { Call, Decision, ParsedQuestion, Secret, State } from "../types";
import { CALLERS, CFO, OWNER, type DOp, SECRET_KEY } from "./arbitraries";
import { START } from "./harness";

export interface DStep {
  op: DOp;
  now: number;
  before: State;
  after: State;
  decision?: Decision;
  value?: string;
  callId?: string;
  charged?: number;
  /** When the server answered the call straight away. */
  answered?: { decision: Decision; charged: number; value?: string };
}

/** Evidence is a file, a locator and a hash; never contents. */
export const evidenceFor = (callId: string) => [{ file: "vaults/finops/q4-budget.csv", locator: `row:${callId}`, sha256: "c".repeat(64) }];

export const lineIdOf = (caller: number) => `L-${CALLERS[caller]}`;

/** Every caller has a line into the owner that the owner approved. */
export function disclosureWorld(secret: Secret, budgets: readonly number[]): State {
  let s: State = {
    ...emptyState(),
    jacks: { [OWNER]: { id: OWNER, name: "FinOps", kind: "team", owners: [OWNER, CFO] } },
    secrets: { [secret.key]: secret },
  };
  CALLERS.forEach((from, i) => {
    const r = requestLine(
      s,
      { id: lineIdOf(i), from, to: OWNER, topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: budgets[i] ?? 10_000, reason: "planning" },
      from,
      START,
    );
    if (!r.ok) throw new Error(r.reason);
    const a = approveLine(r.state, lineIdOf(i), OWNER, {}, START);
    if (!a.ok) throw new Error(a.reason);
    s = a.state;
  });
  return s;
}

/**
 * Plays a disclosure scenario. The "server" answers each connected threshold question from the
 * true value, which is the only place the true value is used.
 */
export function runDisclosure(secret: Secret, truth: number, budgets: readonly number[], ops: readonly DOp[]): { state: State; steps: DStep[]; now: number } {
  let state = disclosureWorld(secret, budgets);
  let now = START;
  let n = 0;
  const asked: ParsedQuestion[][] = CALLERS.map(() => []);
  const steps: DStep[] = [];
  const serve = (id: string, step: DStep) => {
    const q = state.calls[id]?.call.parsed;
    if (q?.kind !== "threshold") return;
    const r = deliverAnswer(state, id, replyFor(q, truth >= q.x), now, evidenceFor(id));
    state = r.state;
    step.answered = { decision: r.decision, charged: r.chargedMillibits, ...(r.value !== undefined ? { value: r.value } : {}) };
  };
  for (const op of ops) {
    const before = state;
    const step: DStep = { op, now, before, after: before };
    switch (op.kind) {
      case "ask": {
        const text = op.probing ? (op.q.negate ? `below RM${op.q.x}?` : `at least RM${op.q.x}?`) : "can we cover the renewal?";
        const call: Call = { id: `c${n++}`, from: CALLERS[op.caller] as string, to: OWNER, topic: "tools", text, parsed: op.q };
        asked[op.caller]?.push(op.q);
        const r = routeCall(state, call, now);
        state = r.state;
        step.decision = r.decision;
        step.callId = call.id;
        if (r.value !== undefined) step.value = r.value;
        if (r.decision === "CONNECT" && op.answerNow) serve(call.id, step);
        break;
      }
      case "again": {
        const list = asked[op.caller] as ParsedQuestion[];
        const q = list[op.pick % Math.max(list.length, 1)];
        if (q?.kind === "threshold") {
          const text = op.probing ? (q.negate ? `below RM${q.x}?` : `at least RM${q.x}?`) : "same question again";
          const call: Call = { id: `c${n++}`, from: CALLERS[op.caller] as string, to: OWNER, topic: "tools", text, parsed: q };
          const r = routeCall(state, call, now);
          state = r.state;
          step.decision = r.decision;
          step.callId = call.id;
          if (r.value !== undefined) step.value = r.value;
          if (r.decision === "CONNECT" && op.answerNow) serve(call.id, step);
        }
        break;
      }
      case "answer": {
        const pending = Object.entries(state.calls).filter(([, rec]) => rec.status === "CONNECTED");
        if (pending.length) {
          const [id, rec] = pending[op.pick % pending.length] as [string, (typeof pending)[number][1]];
          const q = rec.call.parsed;
          if (q?.kind === "threshold") {
            const value = replyFor(q, truth >= q.x);
            const r = deliverAnswer(state, id, value, now, evidenceFor(id));
            state = r.state;
            step.decision = r.decision;
            step.charged = r.chargedMillibits;
            step.callId = id;
            if (r.value !== undefined) step.value = r.value;
          }
        }
        break;
      }
      case "advance":
        now += op.ms;
        break;
      case "release":
        state = releaseLine(state, lineIdOf(op.caller), now).state;
        break;
      case "reseal":
        state = reseal(state, SECRET_KEY, OWNER, now).state;
        break;
    }
    step.after = state;
    steps.push(step);
  }
  return { state, steps, now };
}
