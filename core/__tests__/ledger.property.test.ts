import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { deliverAnswer } from "../ledger";
import { isExpired } from "../lines";
import { WINDOW_MS } from "../types";
import type { Line } from "../types";
import { ops, type Op } from "./arbitraries";
import { runOps } from "./harness";

const RUNS = { numRuns: 300 };

/** True when a line cannot deliver at `now` (closed, possessed, expired, or dead inside its window). */
function cannotDeliver(line: Line, now: number): boolean {
  if (line.status === "CLOSED" || line.status === "POSSESSED") return true;
  if (isExpired(line, now)) return true;
  return line.status === "DEAD" && now - line.windowStart < WINDOW_MS;
}

// Feature: core, Property 1: Budget
describe("P1 budget", () => {
  it("spentMillibits never exceeds budgetMillibits within a window", () => {
    fc.assert(
      fc.property(ops(), (sequence) => {
        const { steps } = runOps(sequence);
        return steps.every((s) => Object.values(s.after.lines).every((l) => l.spentMillibits <= l.budgetMillibits));
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 2: Allowed answers
describe("P2 allowed answers", () => {
  it("every delivered value is one of the line's allowed answers", () => {
    fc.assert(
      fc.property(ops(), (sequence) => {
        const { state, steps } = runOps(sequence);
        const delivered = steps.filter((s) => s.decision === "DELIVERED");
        const stepsOk = delivered.every((s) => {
          const rec = s.after.calls[s.callId ?? ""];
          const line = s.after.lines[rec?.lineId ?? ""];
          return !!line && line.allowedAnswers.includes(s.value ?? "");
        });
        const recordsOk = Object.values(state.calls).every(
          (r) => r.status !== "ANSWERED" || !!state.lines[r.lineId]?.allowedAnswers.includes(r.value ?? ""),
        );
        return stepsOk && recordsOk;
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 3: Closed lines
describe("P3 closed lines", () => {
  it("CLOSED, DEAD, POSSESSED and expired lines never deliver and never charge", () => {
    fc.assert(
      fc.property(ops(), (sequence) => {
        const { steps } = runOps(sequence);
        return steps.every((s) => {
          if (s.op.kind === "call" && s.decision) {
            const rec = s.after.calls[s.callId ?? ""];
            const line = rec ? s.before.lines[rec.lineId] : undefined;
            return !(s.decision === "CONNECT" && line && cannotDeliver(line, s.now));
          }
          if (s.op.kind === "answer" && s.decision && s.callId) {
            const line = s.before.lines[s.before.calls[s.callId]?.lineId ?? ""];
            if (!line || !cannotDeliver(line, s.now)) return true;
            return s.decision !== "DELIVERED" && s.charged === 0;
          }
          return true;
        });
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 4: Idempotency
describe("P4 idempotency", () => {
  it("answering the same call twice charges once", () => {
    fc.assert(
      fc.property(ops(), (sequence) => {
        const { state, now } = runOps(sequence);
        let s = state;
        for (const [id, rec] of Object.entries(state.calls)) {
          if (rec.status !== "ANSWERED") continue;
          const spent = Object.values(s.lines).map((l) => l.spentMillibits);
          const again = deliverAnswer(s, id, rec.value ?? "", now);
          if (again.decision !== "DUPLICATE" || again.chargedMillibits !== 0) return false;
          if (!Object.values(again.state.lines).every((l, i) => l.spentMillibits === spent[i])) return false;
          s = again.state;
        }
        return true;
      }),
      RUNS,
    );
  });

  it("charges at most one DELIVERED per call across a whole run", () => {
    fc.assert(
      fc.property(ops(), (sequence) => {
        const { steps } = runOps(sequence);
        const counts = new Map<string, number>();
        for (const s of steps) if (s.decision === "DELIVERED" && s.callId) counts.set(s.callId, (counts.get(s.callId) ?? 0) + 1);
        return [...counts.values()].every((n) => n === 1);
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 7: Deny by default
describe("P7 deny by default", () => {
  it("with no lines every call is refused and the total charge is 0", () => {
    const noLines = ops().map((o) => o.filter((x: Op) => x.kind !== "open"));
    fc.assert(
      fc.property(noLines, (sequence) => {
        const { state, steps } = runOps(sequence);
        const refused = steps.every((s) => s.op.kind !== "call" || s.decision === "NO_LINE");
        const noDelivery = steps.every((s) => s.decision !== "DELIVERED" && s.decision !== "CONNECT");
        const charged = steps.reduce((sum, s) => sum + (s.charged ?? 0), 0);
        expect(Object.keys(state.lines)).toHaveLength(0);
        return refused && noDelivery && charged === 0 && verifyChain(state.chain);
      }),
      RUNS,
    );
  });
});
