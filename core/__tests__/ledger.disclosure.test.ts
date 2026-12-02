import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { deliverAnswer } from "../ledger";
import { openLine } from "../lines";
import { routeCall } from "../routing";
import { emptyState, WINDOW_MS } from "../types";
import type { Call, ParsedQuestion, Secret, State } from "../types";

const KEY = "finops.q4.tools.remaining_rm";
const secret: Secret = { key: KEY, owner: "@finops", label: "Tools left", lo: 0, hi: 120_000, floor: 20_000 };
const T0 = 1_000_000;

type Threshold = Extract<ParsedQuestion, { kind: "threshold" }>;
const th = (x: number, over: Partial<Threshold> = {}): Threshold => ({
  kind: "threshold",
  questionId: `q${x}`,
  secretKey: KEY,
  x,
  negate: false,
  version: "v1",
  yes: "YES",
  no: "NO",
  cacheKey: `ge:${x}`,
  ...over,
});
const call = (id: string, from: string, parsed: ParsedQuestion): Call => ({ id, from, to: "@finops", topic: "tools", text: "question", parsed });

function world(): State {
  let s: State = { ...emptyState(), secrets: { [KEY]: secret } };
  for (const [id, from] of [["L1", "@ana"], ["L2", "@ben"]] as const) {
    const r = openLine(s, { id, from, to: "@finops", topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: 10_000 }, "@finops", T0);
    if (!r.ok) throw new Error(r.reason);
    s = r.state;
  }
  return s;
}
const route = (s: State, c: Call, now = T0) => {
  const r = routeCall(s, c, now);
  expect(r.decision).toBe("CONNECT");
  return r.state;
};

describe("deliverAnswer, thresholds", () => {
  it("narrows knowledge for yes and no", () => {
    let s = route(world(), call("c1", "@ben", th(50_001)));
    s = deliverAnswer(s, "c1", "NO", T0 + 1).state;
    expect(s.knowledge[KEY]).toMatchObject({ lo: 0, hi: 50_000, version: "v1" });
    s = route(s, call("c2", "@ben", th(25_001)));
    s = deliverAnswer(s, "c2", "YES", T0 + 2).state;
    expect(s.knowledge[KEY]).toMatchObject({ lo: 25_001, hi: 50_000 });
  });

  it("maps through negate", () => {
    let s = route(world(), call("c1", "@ben", th(50_001, { negate: true })));
    s = deliverAnswer(s, "c1", "YES", T0 + 1).state; // "below 50,001?" yes => value <= 50,000
    expect(s.knowledge[KEY]).toMatchObject({ lo: 0, hi: 50_000 });
  });

  it("shares knowledge across lines and callers", () => {
    let s = route(world(), call("c1", "@ben", th(50_001)));
    s = deliverAnswer(s, "c1", "NO", T0 + 1).state;
    const r = routeCall(s, call("c2", "@ana", th(60_000)), T0 + 2);
    expect(r).toMatchObject({ decision: "ALREADY_KNOWN", value: "NO" });
  });

  it("leaves knowledge unchanged for values that are neither yes nor no", () => {
    let s = route(world(), call("c1", "@ben", th(50_001, { yes: "YES", no: "NO" })));
    const line = s.lines.L2!;
    s = { ...s, lines: { ...s.lines, L2: { ...line, allowedAnswers: ["YES", "NO", "MAYBE"] } } };
    const r = deliverAnswer(s, "c1", "MAYBE", T0 + 1);
    expect(r.decision).toBe("DELIVERED");
    expect(r.state.knowledge[KEY]).toBeUndefined();
  });

  it("starts from the declared range when the data version changed", () => {
    let s = route(world(), call("c1", "@ben", th(50_001)));
    s = deliverAnswer(s, "c1", "NO", T0 + 1).state;
    s = route(s, call("c2", "@ben", th(25_001, { version: "v2" })));
    s = deliverAnswer(s, "c2", "YES", T0 + 2).state;
    expect(s.knowledge[KEY]).toMatchObject({ lo: 25_001, hi: 120_000, version: "v2" });
  });

  it("re-audits at delivery: two questions routed together cannot jointly break the floor", () => {
    let s = route(world(), call("a", "@ana", th(60_000)));
    s = route(s, call("b", "@ben", th(61_000)));
    const a = deliverAnswer(s, "a", "YES", T0 + 1);
    expect(a.decision).toBe("DELIVERED");
    const b = deliverAnswer(a.state, "b", "NO", T0 + 2); // would leave [60000, 60999]
    expect(b).toMatchObject({ decision: "REFUSED_FLOOR", chargedMillibits: 0 });
    expect(b.state.knowledge[KEY]).toMatchObject({ lo: 60_000, hi: 120_000 });
  });

  it("delivers the implied answer for free when it became known in the meantime", () => {
    let s = route(world(), call("a", "@ana", th(50_001)));
    s = route(s, call("b", "@ben", th(60_000)));
    s = deliverAnswer(s, "a", "NO", T0 + 1).state;
    const b = deliverAnswer(s, "b", "NO", T0 + 2);
    expect(b).toMatchObject({ decision: "ALREADY_KNOWN", chargedMillibits: 0, value: "NO" });
    expect(b.state.lines.L2?.spentMillibits).toBe(0);
  });
});

describe("deliverAnswer, cache and evidence", () => {
  it("writes the cache so a repeat is free", () => {
    let s = route(world(), call("c1", "@ben", th(50_001)));
    s = deliverAnswer(s, "c1", "NO", T0 + 1).state;
    expect(s.cache.L2?.entries["ge:50001|v1"]).toBe("NO");
    const r = routeCall(s, call("c2", "@ben", th(50_001)), T0 + 2);
    expect(r).toMatchObject({ decision: "REPEAT", value: "NO" });
    expect(r.state.lines.L2?.spentMillibits).toBe(1000);
  });

  it("clears the repeat cache when the window resets", () => {
    let s = route(world(), call("c1", "@ben", th(50_001)));
    s = deliverAnswer(s, "c1", "NO", T0 + 1).state;
    const r = routeCall(s, call("c2", "@ben", th(50_001)), T0 + WINDOW_MS);
    expect(r.decision).toBe("ALREADY_KNOWN"); // knowledge persists, the cache does not
  });

  it("stores evidence on the ticket, covered by the hash", () => {
    const ev = [{ file: "q4-budget.csv", locator: "tools", sha256: "ab".repeat(32) }];
    let s = route(world(), call("c1", "@ben", { kind: "computed", questionId: "q", cacheKey: "k" }));
    const r = deliverAnswer(s, "c1", "YES", T0 + 1, ev);
    expect(r.state.chain.at(-1)?.evidence).toEqual(ev);
    expect(verifyChain(r.state.chain)).toBe(true);
    s = r.state;
    const tampered = s.chain.map((t, i) => (i === s.chain.length - 1 ? { ...t, evidence: [] } : t));
    expect(verifyChain(tampered)).toBe(false);
  });
});
