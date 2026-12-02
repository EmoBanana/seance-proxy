import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { approveLine, openLine, requestLine } from "../lines";
import { precheck, replyFor, routeCall } from "../routing";
import { SEALED_REPLY } from "../sealed";
import { emptyState } from "../types";
import type { Call, ParsedQuestion, Secret, State } from "../types";

const KEY = "finops.q4.tools.remaining_rm";
const secret: Secret = { key: KEY, owner: "@finops", label: "Tools left", lo: 0, hi: 120_000, floor: 20_000 };
const T0 = 1_000_000;
const MIN = 60_000;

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

const world = (extra: Partial<State> = {}): State => {
  const base: State = {
    ...emptyState(),
    jacks: { "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops"] } },
    secrets: { [KEY]: secret },
    sealed: { everyone: ["layoff"], byJack: { "@finops": ["investigation"] } },
    ...extra,
  };
  const r = openLine(base, { id: "L1", from: "@ben", to: "@finops", topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: 10_000 }, "@finops", T0);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};
const call = (id: string, over: Partial<Call> = {}): Call => ({ id, from: "@ben", to: "@finops", topic: "tools", text: "is there more than RM50k?", ...over });

describe("step 1: sealed", () => {
  it("answers SEALED by keyword before looking at any line, with the fixed reply and no charge", () => {
    const r = routeCall({ ...emptyState(), sealed: { everyone: ["layoff"], byJack: {} } }, call("c1", { text: "any layoffs coming?" }), T0);
    expect(r).toMatchObject({ decision: "SEALED", value: SEALED_REPLY });
    expect(r.lineId).toBeUndefined();
    expect(r.state.chain).toHaveLength(1);
    expect(r.state.calls.c1).toBeUndefined();
  });

  it("answers SEALED when the parser says so, and uses the target's own list", () => {
    expect(routeCall(world(), call("c1", { parsed: { kind: "sealed" } }), T0).decision).toBe("SEALED");
    expect(routeCall(world(), call("c2", { text: "any investigation?" }), T0).decision).toBe("SEALED");
    expect(routeCall(world(), call("c3", { to: "@secops", text: "any investigation?" }), T0).decision).toBe("NO_LINE");
  });

  it("beats a missing, pending or dead line", () => {
    const dead: State = { ...world(), lines: { L1: { ...world().lines.L1!, status: "DEAD" } } };
    expect(routeCall(dead, call("c1", { text: "layoff?" }), T0).decision).toBe("SEALED");
  });
});

describe("step 2: line status", () => {
  it("refuses a REQUESTED line with LINE_PENDING", () => {
    const base = { ...emptyState(), jacks: {} } as State;
    const r = requestLine(base, { id: "L9", from: "@ana", to: "@finops", topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: 5000 }, "@ana", T0);
    if (!r.ok) throw new Error();
    const out = routeCall(r.state, call("c1", { from: "@ana" }), T0);
    expect(out.decision).toBe("LINE_PENDING");
    expect(out.state.calls.c1).toBeUndefined();
  });

  it("approval turns a pending line into a usable one", () => {
    const r = requestLine(emptyState(), { id: "L9", from: "@ana", to: "@finops", topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: 5000 }, "@ana", T0);
    if (!r.ok) throw new Error();
    const a = approveLine(r.state, "L9", "@finops", {}, T0 + 1);
    if (!a.ok) throw new Error();
    expect(routeCall(a.state, call("c1", { from: "@ana" }), T0 + 2).decision).toBe("CONNECT");
  });
});

describe("steps 3 and 4", () => {
  it("blocks other topics, then refuses unanswerable questions", () => {
    expect(routeCall(world(), call("c1", { topic: "release" }), T0).decision).toBe("TOPIC_BLOCKED");
    expect(routeCall(world(), call("c2", { parsed: { kind: "none" } }), T0).decision).toBe("NOT_ANSWERABLE");
  });

  it("treats thresholds on undeclared secrets, or with replies outside the line's answers, as not answerable", () => {
    expect(routeCall(world(), call("c1", { parsed: th(50_001, { secretKey: "nope" }) }), T0).decision).toBe("NOT_ANSWERABLE");
    expect(routeCall(world(), call("c2", { parsed: th(50_001, { yes: "MAYBE" }) }), T0).decision).toBe("NOT_ANSWERABLE");
  });

  it("does not count NOT_ANSWERABLE or TOPIC_BLOCKED towards the probe detector", () => {
    let s = world();
    for (let i = 0; i < 4; i++) {
      const r = routeCall(s, call(`n${i}`, { text: "above RM50k?", parsed: { kind: "none" } }), T0 + i * MIN);
      s = r.state;
    }
    expect(s.lines.L1?.status).toBe("OPEN");
    expect(routeCall(s, call("ok", { text: "above RM50k?", parsed: th(50_001) }), T0 + 5 * MIN).decision).toBe("CONNECT");
  });
});

describe("steps 5 to 9", () => {
  it("connects an answerable threshold question", () => {
    const r = routeCall(world(), call("c1", { parsed: th(50_001) }), T0);
    expect(r.decision).toBe("CONNECT");
    expect(r.state.calls.c1).toMatchObject({ status: "CONNECTED", counted: true });
  });

  it("answers ALREADY_KNOWN from knowledge, for free, as a final answer that does not count towards probes", () => {
    const s = world({ knowledge: { [KEY]: { key: KEY, lo: 0, hi: 50_000, version: "v1" } } });
    const r = routeCall(s, call("c1", { parsed: th(60_000) }), T0);
    expect(r).toMatchObject({ decision: "ALREADY_KNOWN", value: "NO" });
    expect(r.state.calls.c1).toMatchObject({ status: "ANSWERED", value: "NO", counted: false });
    expect(r.state.lines.L1?.spentMillibits).toBe(0);
    const yes = routeCall(world({ knowledge: { [KEY]: { key: KEY, lo: 25_001, hi: 50_000, version: "v1" } } }), call("c2", { parsed: th(25_001) }), T0);
    expect(yes).toMatchObject({ decision: "ALREADY_KNOWN", value: "YES" });
  });

  it("honours negate for already-known answers", () => {
    const s = world({ knowledge: { [KEY]: { key: KEY, lo: 0, hi: 50_000, version: "v1" } } });
    // "below RM60k?" = not (value >= 60000), and value < 60000 is known, so the reply is YES.
    expect(routeCall(s, call("c1", { parsed: th(60_000, { negate: true }) }), T0)).toMatchObject({ decision: "ALREADY_KNOWN", value: "YES" });
    expect(replyFor(th(5, { negate: true }), true)).toBe("NO");
    expect(replyFor(th(5, { negate: true }), false)).toBe("YES");
  });

  it("resets knowledge when the data version changes", () => {
    const s = world({ knowledge: { [KEY]: { key: KEY, lo: 0, hi: 50_000, version: "v1" } } });
    expect(routeCall(s, call("c1", { parsed: th(60_000, { version: "v2" }) }), T0).decision).toBe("CONNECT");
  });

  it("refuses with REFUSED_FLOOR when either answer would leave fewer than the floor", () => {
    const s = world({ knowledge: { [KEY]: { key: KEY, lo: 25_001, hi: 50_000, version: "v1" } } });
    const r = routeCall(s, call("c1", { parsed: th(37_501) }), T0);
    expect(r.decision).toBe("REFUSED_FLOOR");
    expect(r.state.calls.c1).toMatchObject({ status: "REFUSED", counted: true });
  });

  it("serves a repeat from the cache for free and does not count it", () => {
    const base = world();
    const key = "ge:50001|v1";
    const s: State = { ...base, cache: { L1: { windowStart: base.lines.L1!.windowStart, entries: { [key]: "NO" } } } };
    const r = routeCall(s, call("c1", { parsed: th(50_001) }), T0 + 1);
    expect(r).toMatchObject({ decision: "REPEAT", value: "NO" });
    expect(r.state.calls.c1).toMatchObject({ status: "ANSWERED", value: "NO", counted: false });
    expect(routeCall(s, call("c2", { parsed: th(50_001, { version: "v2" }) }), T0 + 1).decision).toBe("CONNECT");
  });

  it("possesses with reasons PROBE and FLOOR when the floor also refused", () => {
    let s = world({ knowledge: { [KEY]: { key: KEY, lo: 25_001, hi: 50_000, version: "v1" } } });
    s = routeCall(s, call("a", { text: "above RM30k?", parsed: th(30_001) }), T0).state;
    s = routeCall(s, call("b", { text: "above RM40k?", parsed: th(40_001) }), T0 + MIN).state;
    const r = routeCall(s, call("c", { text: "above RM37.5k?", parsed: th(37_501) }), T0 + 2 * MIN);
    expect(r.decision).toBe("POSSESSED");
    expect([...(r.reasons ?? [])].sort()).toEqual(["FLOOR", "PROBE"]);
    expect(r.state.chain.at(-1)?.reasons?.slice().sort()).toEqual(["FLOOR", "PROBE"]);
    expect(r.state.lines.L1?.status).toBe("POSSESSED");
  });

  it("possesses with only PROBE when the auditor did not refuse", () => {
    let s = world();
    s = routeCall(s, call("a", { text: "above RM30k?", parsed: th(30_001) }), T0).state;
    s = routeCall(s, call("b", { text: "above RM40k?", parsed: th(40_001) }), T0 + MIN).state;
    const r = routeCall(s, call("c", { text: "above RM50k?", parsed: th(50_001) }), T0 + 2 * MIN);
    expect(r).toMatchObject({ decision: "POSSESSED", reasons: ["PROBE"] });
  });

  it("appends exactly one ticket per decision", () => {
    let s = world();
    const calls = [call("a", { text: "layoff?" }), call("b", { topic: "x" }), call("c", { parsed: { kind: "none" } }), call("d", { parsed: th(50_001) }), call("d", { parsed: th(50_001) })];
    calls.forEach((c, i) => {
      const before = s.chain.length;
      s = routeCall(s, c, T0 + i).state;
      expect(s.chain.length).toBe(before + 1);
    });
    expect(verifyChain(s.chain)).toBe(true);
  });
});

describe("precheck", () => {
  it("returns the step 1 or 2 refusal with its ticket", () => {
    const sealed = precheck(world(), call("c1", { text: "layoffs?" }), T0);
    expect(sealed.decision).toBe("SEALED");
    expect(sealed.state.chain).toHaveLength(1);
    const none = precheck(emptyState(), call("c2"), T0);
    expect(none.decision).toBe("NO_LINE");
    expect(none.state.chain).toHaveLength(1);
  });

  it("returns CONTINUE with no ticket and no state change otherwise, even when routeCall would refuse later", () => {
    const s = world();
    for (const c of [call("c1", { parsed: th(50_001) }), call("c2", { topic: "release" }), call("c3", { parsed: { kind: "none" } })]) {
      const r = precheck(s, c, T0);
      expect(r.decision).toBe("CONTINUE");
      expect(r.state).toBe(s);
    }
  });
});
