import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { openLine } from "../lines";
import { routeCall } from "../routing";
import { emptyState, WINDOW_MS } from "../types";
import type { Call, Line, LineDraft, State } from "../types";

const T0 = 1_000_000;
const MIN = 60_000;

const draft = (over: Partial<LineDraft> = {}): LineDraft => ({
  id: "L1",
  from: "@ana",
  to: "@wenn",
  topics: ["release"],
  allowedAnswers: ["ON_TRACK", "AT_RISK", "LATE"],
  budgetMillibits: 5000,
  ...over,
});
const withLine = (over: Partial<LineDraft> = {}): State => {
  const r = openLine(emptyState(), draft(over), "@wenn", T0);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const patchLine = (s: State, over: Partial<Line>): State => ({
  ...s,
  lines: { L1: { ...(s.lines.L1 as Line), ...over } },
});
const call = (id: string, over: Partial<Call> = {}): Call => ({
  id,
  from: "@ana",
  to: "@wenn",
  topic: "release",
  text: "is the release on track?",
  ...over,
});

describe("routeCall", () => {
  it("returns NO_LINE with no line and charges nothing", () => {
    const r = routeCall(emptyState(), call("c1"), T0);
    expect(r.decision).toBe("NO_LINE");
    expect(r.state.chain).toHaveLength(1);
  });

  it("returns NO_LINE for a different caller", () => {
    expect(routeCall(withLine(), call("c1", { from: "@ben" }), T0).decision).toBe("NO_LINE");
  });

  it("returns TOPIC_BLOCKED for another topic", () => {
    const r = routeCall(withLine(), call("c1", { topic: "salaries" }), T0);
    expect(r.decision).toBe("TOPIC_BLOCKED");
    expect(r.lineId).toBe("L1");
  });

  it.each([["CLOSED", "CLOSED"], ["DEAD", "DEAD_LINE"], ["POSSESSED", "POSSESSED"]] as const)(
    "refuses a %s line with %s",
    (status, decision) => {
      const s = withLine();
      const stuck = patchLine(s, { status, spentMillibits: 5000 });
      const r = routeCall(stuck, call("c1"), T0 + 1);
      expect(r.decision).toBe(decision);
      expect(r.state.calls.c1).toBeUndefined();
    },
  );

  it("refuses an expired line as CLOSED", () => {
    const r = routeCall(withLine({ expiresAt: T0 + 10 }), call("c1"), T0 + 10);
    expect(r.decision).toBe("CLOSED");
    expect(JSON.stringify(r.state.chain[0]?.payload)).toContain("expired");
  });

  it("refills a DEAD line after the window and connects", () => {
    const s = withLine();
    const dead = patchLine(s, { status: "DEAD", spentMillibits: 5000 });
    const r = routeCall(dead, call("c1"), T0 + WINDOW_MS);
    expect(r.decision).toBe("CONNECT");
    expect(r.state.lines.L1).toMatchObject({ status: "OPEN", spentMillibits: 0 });
  });

  it("connects an open line and records the call", () => {
    const r = routeCall(withLine(), call("c1"), T0);
    expect(r.decision).toBe("CONNECT");
    expect(r.state.calls.c1).toMatchObject({ status: "CONNECTED", counted: true });
  });

  it("possesses the line on the third probing call and refuses it", () => {
    let s = withLine({ topics: ["tools"] });
    const texts = ["above RM50k?", "above RM25k?", "above RM37.5k?"];
    const decisions: string[] = [];
    texts.forEach((text, i) => {
      const r = routeCall(s, call(`c${i}`, { topic: "tools", text }), T0 + i * MIN);
      decisions.push(r.decision);
      s = r.state;
    });
    expect(decisions).toEqual(["CONNECT", "CONNECT", "POSSESSED"]);
    expect(s.lines.L1?.status).toBe("POSSESSED");
    expect(s.chain.at(-1)?.type).toBe("POSSESSED");
    expect(routeCall(s, call("c9", { topic: "tools" }), T0 + 4 * MIN).decision).toBe("POSSESSED");
  });

  it("appends exactly one ticket per decision and keeps a valid chain", () => {
    let s = withLine();
    for (const [i, c] of [call("a"), call("b", { from: "@ben" }), call("c", { topic: "x" })].entries()) {
      const before = s.chain.length;
      s = routeCall(s, c, T0 + i).state;
      expect(s.chain.length).toBe(before + 1);
    }
    expect(verifyChain(s.chain)).toBe(true);
  });

  it("answers a repeated call id with DUPLICATE", () => {
    const first = routeCall(withLine(), call("c1"), T0);
    expect(routeCall(first.state, call("c1"), T0 + 1).decision).toBe("DUPLICATE");
  });

  it("does not mutate its input", () => {
    const s = withLine();
    const copy = JSON.stringify(s);
    routeCall(s, call("c1"), T0);
    expect(JSON.stringify(s)).toBe(copy);
  });
});
