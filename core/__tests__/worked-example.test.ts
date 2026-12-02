import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { knowledgeFor, maxRevealedMillibits, revealedMillibits } from "../auditor";
import { displayBits } from "../bits";
import { deliverAnswer } from "../ledger";
import { approveLine, requestLine } from "../lines";
import { replyFor, routeCall } from "../routing";
import { emptyState } from "../types";
import type { Call, ParsedQuestion, Secret, State } from "../types";

// Secret finops.q4.tools.remaining_rm: range 0-120,000, floor 20,000, true value 37,400.
const KEY = "finops.q4.tools.remaining_rm";
const secret: Secret = { key: KEY, owner: "@finops", label: "Tools budget left", lo: 0, hi: 120_000, floor: 20_000 };
const TRUTH = 37_400;
const T0 = 1_700_000_000_000;
const MIN = 60_000;

type Threshold = Extract<ParsedQuestion, { kind: "threshold" }>;
const th = (x: number): Threshold => ({ kind: "threshold", questionId: `q${x}`, secretKey: KEY, x, negate: false, version: "v1", yes: "YES", no: "NO", cacheKey: `ge:${x}` });

function approvedLine(s: State, id: string, from: string, now: number): State {
  const r = requestLine(s, { id, from, to: "@finops", topics: ["tools"], allowedAnswers: ["YES", "NO"], budgetMillibits: 10_000, reason: "Tools planning" }, from, now);
  if (!r.ok) throw new Error(r.reason);
  const a = approveLine(r.state, id, "@finops", {}, now);
  if (!a.ok) throw new Error(a.reason);
  return a.state;
}

/** Routes the call; when connected, the "server" computes the answer from the true value and delivers it. */
function ask(s: State, id: string, from: string, text: string, x: number, now: number) {
  const q = th(x);
  const call: Call = { id, from, to: "@finops", topic: "tools", text, parsed: q };
  const routed = routeCall(s, call, now);
  if (routed.decision !== "CONNECT") return { routed, delivered: undefined, state: routed.state };
  const delivered = deliverAnswer(routed.state, id, replyFor(q, TRUTH >= x), now);
  return { routed, delivered, state: delivered.state };
}

describe("worked example: Ben probes, Ana asks around it", () => {
  let s: State = {
    ...emptyState(),
    jacks: { "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops"] } },
    secrets: { [KEY]: secret },
  };
  s = approvedLine(s, "L-ben", "@ben", T0);

  it("runs the five steps", () => {
    // 1. Ben, "above RM50k?" -> x = 50001 -> ANSWER -> NO -> knowledge 0-50,000
    const one = ask(s, "b1", "@ben", "above RM50k?", 50_001, T0 + MIN);
    expect(one.routed.decision).toBe("CONNECT");
    expect(one.delivered).toMatchObject({ decision: "DELIVERED", value: "NO", chargedMillibits: 1000 });
    expect(knowledgeFor(one.state, KEY, "v1")).toMatchObject({ lo: 0, hi: 50_000 });

    // 2. Ben, "above RM25k?" -> x = 25001 -> ANSWER -> YES -> knowledge 25,001-50,000 (2.26 of 2.58 bits)
    const two = ask(one.state, "b2", "@ben", "above RM25k?", 25_001, T0 + 2 * MIN);
    expect(two.delivered).toMatchObject({ decision: "DELIVERED", value: "YES" });
    const k = knowledgeFor(two.state, KEY, "v1");
    expect(k).toMatchObject({ lo: 25_001, hi: 50_000 });
    expect(displayBits(revealedMillibits(secret, k!))).toBe("2.26");
    expect(displayBits(maxRevealedMillibits(secret))).toBe("2.58");

    // 3. Ben, "above RM37.5k?" -> x = 37501 -> both halves hold 12,500 values -> REFUSE_FLOOR;
    //    the probe detector also fires -> POSSESSED with reasons FLOOR and PROBE.
    const three = ask(two.state, "b3", "@ben", "above RM37.5k?", 37_501, T0 + 3 * MIN);
    expect(three.routed.decision).toBe("POSSESSED");
    expect([...(three.routed.reasons ?? [])].sort()).toEqual(["FLOOR", "PROBE"]);
    expect(three.state.lines["L-ben"]?.status).toBe("POSSESSED");
    expect(three.state.chain.at(-1)).toMatchObject({ type: "POSSESSED" });
    expect(knowledgeFor(three.state, KEY, "v1")).toMatchObject({ lo: 25_001, hi: 50_000 });

    // 4. Ana, on her own freshly approved line, "could we cover a RM37.5k tools renewal?" -> x = 37500
    //    -> REFUSED_FLOOR. She has asked nothing before and the detector does not fire.
    const withAna = approvedLine(three.state, "L-ana", "@ana", T0 + 4 * MIN);
    const four = ask(withAna, "a1", "@ana", "could we cover a RM37.5k tools renewal?", 37_500, T0 + 5 * MIN);
    expect(four.routed.decision).toBe("REFUSED_FLOOR");
    expect(four.state.lines["L-ana"]?.status).toBe("OPEN");
    expect(four.state.lines["L-ana"]?.spentMillibits).toBe(0);

    // 5. Ana, "is there at least RM60k left for tools?" -> x = 60000 > hi -> ALREADY_KNOWN: NO, 0 bits.
    const five = ask(four.state, "a2", "@ana", "is there at least RM60k left for tools?", 60_000, T0 + 6 * MIN);
    expect(five.routed).toMatchObject({ decision: "ALREADY_KNOWN", value: "NO" });
    expect(five.state.lines["L-ana"]?.spentMillibits).toBe(0);
    expect(five.state.calls.a2).toMatchObject({ status: "ANSWERED", value: "NO" });

    // One ticket per decision, chain intact.
    expect(five.state.chain.map((t) => t.type)).toEqual(["CONNECT", "DELIVERED", "CONNECT", "DELIVERED", "POSSESSED", "REFUSED_FLOOR", "ALREADY_KNOWN"]);
    expect(verifyChain(five.state.chain)).toBe(true);
  });
});
