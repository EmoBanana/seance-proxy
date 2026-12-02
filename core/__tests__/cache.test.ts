import { describe, expect, it } from "vitest";
import { cacheKeyOf, clearCache, getCached, putCached } from "../cache";
import { openLine, refillInState, releaseLine } from "../lines";
import { emptyState, WINDOW_MS } from "../types";
import type { Line, ParsedQuestion, State } from "../types";

const T0 = 5_000;
const opened = (): { state: State; line: Line } => {
  const r = openLine(emptyState(), { id: "L1", from: "@ana", to: "@wenn", topics: ["t"], allowedAnswers: ["YES", "NO"], budgetMillibits: 5000 }, "@wenn", T0);
  if (!r.ok) throw new Error(r.reason);
  return r;
};
const threshold: ParsedQuestion = { kind: "threshold", questionId: "q", secretKey: "s", x: 5, negate: false, version: "v1", yes: "YES", no: "NO", cacheKey: "ck" };

describe("cacheKeyOf", () => {
  it("includes the data version for thresholds and nothing for non-answers", () => {
    expect(cacheKeyOf(threshold)).toBe("ck|v1");
    expect(cacheKeyOf({ ...threshold, version: "v2" })).toBe("ck|v2");
    expect(cacheKeyOf({ kind: "computed", questionId: "q", cacheKey: "c" })).toBe("c");
    expect(cacheKeyOf({ kind: "documents", cacheKey: "d" })).toBe("d");
    expect(cacheKeyOf({ kind: "none" })).toBeUndefined();
    expect(cacheKeyOf({ kind: "sealed" })).toBeUndefined();
    expect(cacheKeyOf(undefined)).toBeUndefined();
  });
});

describe("line cache", () => {
  it("hits on the same key and misses on another", () => {
    const { state, line } = opened();
    const s = putCached(state, line, "a", "YES");
    expect(getCached(s, line, "a")).toBe("YES");
    expect(getCached(s, line, "b")).toBeUndefined();
    expect(getCached(state, line, "a")).toBeUndefined();
  });

  it("does not hit on inherited property names", () => {
    const { state, line } = opened();
    expect(getCached(putCached(state, line, "a", "YES"), line, "toString")).toBeUndefined();
  });

  it("is per line", () => {
    const { state, line } = opened();
    const s = putCached(state, line, "a", "YES");
    expect(getCached(s, { ...line, id: "L2" }, "a")).toBeUndefined();
  });

  it("is cleared when the window resets", () => {
    const { state, line } = opened();
    const s = putCached(state, line, "a", "YES");
    const r = refillInState(s, line, T0 + WINDOW_MS);
    expect(r.state.cache.L1).toBeUndefined();
    expect(getCached(r.state, r.line, "a")).toBeUndefined();
    expect(getCached(s, r.line, "a")).toBeUndefined(); // stale window never hits
  });

  it("is cleared on release", () => {
    const { state, line } = opened();
    const dead: State = { ...putCached(state, line, "a", "YES"), lines: { L1: { ...line, status: "DEAD" } } };
    const r = releaseLine(dead, "L1", T0 + 10);
    expect(r.ok && r.state.cache.L1).toBeUndefined();
  });

  it("clearCache is a no-op for unknown lines and does not mutate", () => {
    const { state } = opened();
    expect(clearCache(state, "zzz")).toBe(state);
  });
});
