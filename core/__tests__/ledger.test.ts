import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { deliverAnswer } from "../ledger";
import { openLine } from "../lines";
import { routeCall } from "../routing";
import { emptyState, WINDOW_MS } from "../types";
import type { Line, State } from "../types";

const T0 = 1_000_000;

function connected(budget = 3000, answers = ["ON_TRACK", "AT_RISK", "LATE"]): State {
  const o = openLine(emptyState(), { id: "L1", from: "@ana", to: "@wenn", topics: ["release"], allowedAnswers: answers, budgetMillibits: budget }, "@wenn", T0);
  if (!o.ok) throw new Error(o.reason);
  let s = o.state;
  for (const id of ["c1", "c2", "c3"]) {
    s = routeCall(s, { id, from: "@ana", to: "@wenn", topic: "release", text: "status?" }, T0).state;
  }
  return s;
}
const patch = (s: State, over: Partial<Line>): State => ({ ...s, lines: { L1: { ...(s.lines.L1 as Line), ...over } } });

describe("deliverAnswer", () => {
  it("delivers an allowed value and charges its cost", () => {
    const r = deliverAnswer(connected(), "c1", "AT_RISK", T0 + 1);
    expect(r).toMatchObject({ decision: "DELIVERED", chargedMillibits: 1585, value: "AT_RISK" });
    expect(r.state.lines.L1?.spentMillibits).toBe(1585);
    expect(r.state.calls.c1?.status).toBe("ANSWERED");
  });

  it("rejects values that are not exactly allowed, charging nothing", () => {
    for (const v of ["at_risk", "AT_RISK ", "MAYBE", ""]) {
      const r = deliverAnswer(connected(), "c1", v, T0 + 1);
      expect(r).toMatchObject({ decision: "REJECTED_VALUE", chargedMillibits: 0 });
      expect(r.state.lines.L1?.spentMillibits).toBe(0);
    }
  });

  it("answers a second delivery of the same call with DUPLICATE and no charge", () => {
    const first = deliverAnswer(connected(), "c1", "LATE", T0 + 1);
    const again = deliverAnswer(first.state, "c1", "LATE", T0 + 2);
    expect(again).toMatchObject({ decision: "DUPLICATE", chargedMillibits: 0 });
    expect(again.state.lines.L1?.spentMillibits).toBe(1585);
  });

  it("kills the line instead of exceeding the budget", () => {
    let s = deliverAnswer(connected(3000), "c1", "LATE", T0 + 1).state; // 1585 spent
    const r = deliverAnswer(s, "c2", "LATE", T0 + 2); // would be 3170 > 3000
    expect(r).toMatchObject({ decision: "DEAD_LINE", chargedMillibits: 0 });
    expect(r.state.lines.L1).toMatchObject({ status: "DEAD", spentMillibits: 1585 });
    expect(r.state.calls.c2?.status).toBe("CONNECTED");
  });

  it("allows spending exactly the budget", () => {
    const r = deliverAnswer(connected(1585), "c1", "LATE", T0 + 1);
    expect(r.decision).toBe("DELIVERED");
  });

  it("refuses on closed, possessed and expired lines", () => {
    expect(deliverAnswer(patch(connected(), { status: "CLOSED" }), "c1", "LATE", T0 + 1).decision).toBe("CLOSED");
    expect(deliverAnswer(patch(connected(), { status: "POSSESSED" }), "c1", "LATE", T0 + 1).decision).toBe("POSSESSED");
    expect(deliverAnswer(patch(connected(), { expiresAt: T0 + 5 }), "c1", "LATE", T0 + 5).decision).toBe("CLOSED");
  });

  it("reopens a DEAD line after the window and charges anew", () => {
    const dead = patch(connected(), { status: "DEAD", spentMillibits: 3000 });
    const r = deliverAnswer(dead, "c1", "LATE", T0 + WINDOW_MS);
    expect(r).toMatchObject({ decision: "DELIVERED", chargedMillibits: 1585 });
    expect(r.state.lines.L1?.spentMillibits).toBe(1585);
  });

  it("refuses unknown calls", () => {
    expect(deliverAnswer(connected(), "nope", "LATE", T0).decision).toBe("NO_LINE");
  });

  it("appends one ticket per decision and keeps the chain valid", () => {
    const s0 = connected();
    let s = s0;
    for (const v of ["LATE", "bad", "LATE"]) {
      const before = s.chain.length;
      s = deliverAnswer(s, "c1", v, T0 + 1).state;
      expect(s.chain.length).toBe(before + 1);
    }
    expect(verifyChain(s.chain)).toBe(true);
    expect(s0.chain.length).toBe(3);
  });
});
