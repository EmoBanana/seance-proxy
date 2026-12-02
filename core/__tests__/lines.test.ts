import { describe, expect, it } from "vitest";
import { closeLine, findLine, openLine, refillIfWindowElapsed, releaseLine } from "../lines";
import { emptyState, WINDOW_MS } from "../types";
import type { Line, LineDraft, State } from "../types";

const draft = (over: Partial<LineDraft> = {}): LineDraft => ({
  id: "L1",
  from: "@ana",
  to: "@wenn",
  topics: ["release"],
  allowedAnswers: ["ON_TRACK", "AT_RISK", "LATE"],
  budgetMillibits: 5000,
  ...over,
});

const opened = (over: Partial<LineDraft> = {}, now = 1000): { state: State; line: Line } => {
  const r = openLine(emptyState(), draft(over), "@wenn", now);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe("openLine", () => {
  it("creates an OPEN line with a fresh window and no input mutation", () => {
    const before = emptyState();
    const r = openLine(before, draft(), "@wenn", 1000);
    expect(r.ok && r.line).toMatchObject({ status: "OPEN", spentMillibits: 0, windowStart: 1000, windowDays: 7, askFirst: false });
    expect(before.lines).toEqual({});
  });

  it("rejects bad allowed answers, bad budgets and duplicate ids", () => {
    expect(openLine(emptyState(), draft({ allowedAnswers: ["YES"] }), "@wenn", 0).ok).toBe(false);
    expect(openLine(emptyState(), draft({ allowedAnswers: ["YES", "yes"] }), "@wenn", 0).ok).toBe(false);
    expect(openLine(emptyState(), draft({ allowedAnswers: ["YES", "YES"] }), "@wenn", 0).ok).toBe(false);
    expect(openLine(emptyState(), draft({ budgetMillibits: -1 }), "@wenn", 0).ok).toBe(false);
    const { state } = opened();
    expect(openLine(state, draft(), "@wenn", 0).ok).toBe(false);
  });

  it("accepts digits in allowed answers", () => {
    expect(openLine(emptyState(), draft({ allowedAnswers: ["QUOTE_RM12K", "QUOTE_RM15K"] }), "@wenn", 0).ok).toBe(true);
  });
});

describe("closeLine and releaseLine", () => {
  it("closes a line", () => {
    const { state } = opened();
    const r = closeLine(state, "L1");
    expect(r.ok && r.line.status).toBe("CLOSED");
    expect(state.lines.L1?.status).toBe("OPEN");
  });

  it("releases DEAD and POSSESSED lines with a new window and zero spend", () => {
    for (const status of ["DEAD", "POSSESSED"] as const) {
      const { state, line } = opened();
      const stuck: State = { ...state, lines: { L1: { ...line, status, spentMillibits: 4000 } } };
      const r = releaseLine(stuck, "L1", 99_000);
      expect(r.ok && r.line).toMatchObject({ status: "OPEN", spentMillibits: 0, windowStart: 99_000 });
    }
  });

  it("does not release OPEN or CLOSED lines", () => {
    const { state } = opened();
    expect(releaseLine(state, "L1", 5).ok).toBe(false);
    const closed = closeLine(state, "L1");
    expect(closed.ok && releaseLine(closed.state, "L1", 5).ok).toBe(false);
  });
});

describe("refillIfWindowElapsed", () => {
  const base: Line = opened().line;

  it("keeps the line inside the window", () => {
    const l = { ...base, spentMillibits: 3000 };
    expect(refillIfWindowElapsed(l, base.windowStart + WINDOW_MS - 1)).toBe(l);
  });

  it("resets spend at exactly one window and reopens a DEAD line", () => {
    const l: Line = { ...base, spentMillibits: 5000, status: "DEAD" };
    const r = refillIfWindowElapsed(l, base.windowStart + WINDOW_MS);
    expect(r).toMatchObject({ spentMillibits: 0, status: "OPEN", windowStart: base.windowStart + WINDOW_MS });
  });

  it("aligns to whole windows", () => {
    const r = refillIfWindowElapsed(base, base.windowStart + 2.5 * WINDOW_MS);
    expect(r.windowStart).toBe(base.windowStart + 2 * WINDOW_MS);
  });

  it("leaves POSSESSED and CLOSED statuses alone", () => {
    for (const status of ["POSSESSED", "CLOSED"] as const) {
      const r = refillIfWindowElapsed({ ...base, status, spentMillibits: 10 }, base.windowStart + WINDOW_MS);
      expect(r.status).toBe(status);
      expect(r.spentMillibits).toBe(0);
    }
  });
});

describe("findLine", () => {
  it("prefers an open line carrying the topic", () => {
    let s = opened({ id: "A", topics: ["x"] }).state;
    const r = openLine(s, draft({ id: "B", topics: ["release"] }), "@wenn", 0);
    if (!r.ok) throw new Error();
    s = r.state;
    expect(findLine(s, "@ana", "@wenn", "release")?.id).toBe("B");
    expect(findLine(s, "@ana", "@wenn", "other")?.id).toBe("A");
    expect(findLine(s, "@ben", "@wenn", "release")).toBeUndefined();
  });
});
