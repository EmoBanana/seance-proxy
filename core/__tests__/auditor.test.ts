import { describe, expect, it } from "vitest";
import { verifyChain } from "../audit";
import { audit, impliedYes, knowledgeFor, learn, maxRevealedMillibits, reseal, revealedMillibits } from "../auditor";
import { displayBits } from "../bits";
import { emptyState } from "../types";
import type { Knowledge, Secret, State } from "../types";

const KEY = "finops.q4.tools.remaining_rm";
const secret: Secret = { key: KEY, owner: "@finops", label: "Tools left", lo: 0, hi: 120_000, floor: 20_000 };
const base = (): State => ({
  ...emptyState(),
  secrets: { [KEY]: secret },
  jacks: { "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops", "@cfo"] } },
});
const k = (lo: number, hi: number, version = "v1"): Knowledge => ({ key: KEY, lo, hi, version });

describe("audit", () => {
  const known = { lo: 0, hi: 120_000 };

  it("says ALREADY_KNOWN at or below lo (yes) and above hi (no)", () => {
    expect(audit(known, 0, 20_000)).toBe("ALREADY_KNOWN");
    expect(audit(known, -5, 20_000)).toBe("ALREADY_KNOWN");
    expect(audit(known, 120_001, 20_000)).toBe("ALREADY_KNOWN");
    expect(audit(known, 200_000, 20_000)).toBe("ALREADY_KNOWN");
    expect(impliedYes(known, 0)).toBe(true);
    expect(impliedYes(known, 120_001)).toBe(false);
  });

  it("answers when both outcomes keep at least the floor", () => {
    expect(audit(known, 50_001, 20_000)).toBe("ANSWER");
    expect(audit(known, 20_000, 20_000)).toBe("ANSWER"); // no leaves exactly 20,000
    expect(audit(known, 100_001, 20_000)).toBe("ANSWER"); // yes leaves 20,000
  });

  it("refuses at both floor edges", () => {
    expect(audit(known, 19_999, 20_000)).toBe("REFUSE_FLOOR"); // no leaves 19,999
    expect(audit(known, 100_002, 20_000)).toBe("REFUSE_FLOOR"); // yes leaves 19,999
    expect(audit({ lo: 25_001, hi: 50_000 }, 37_501, 20_000)).toBe("REFUSE_FLOOR");
    expect(audit({ lo: 25_001, hi: 50_000 }, 37_500, 20_000)).toBe("REFUSE_FLOOR");
  });

  it("refuses non-integer thresholds", () => {
    expect(audit(known, 50_000.5, 20_000)).toBe("REFUSE_FLOOR");
    expect(audit(known, Number.NaN, 20_000)).toBe("REFUSE_FLOOR");
  });
});

describe("learn", () => {
  it("narrows on yes and no", () => {
    expect(learn(k(0, 120_000), 25_001, true)).toMatchObject({ lo: 25_001, hi: 120_000 });
    expect(learn(k(0, 120_000), 50_001, false)).toMatchObject({ lo: 0, hi: 50_000 });
  });

  it("never widens or crosses over", () => {
    const now = k(25_001, 50_000);
    expect(learn(now, 10, true)).toEqual(now);
    expect(learn(now, 60_000, false)).toEqual(now);
    expect(learn(now, 60_000, true)).toEqual(now);
  });
});

describe("knowledgeFor", () => {
  it("returns the declared range when nothing is stored", () => {
    expect(knowledgeFor(base(), KEY, "v1")).toEqual(k(0, 120_000));
  });

  it("returns stored knowledge for the same version, and resets on a new version", () => {
    const s: State = { ...base(), knowledge: { [KEY]: k(25_001, 50_000, "v1") } };
    expect(knowledgeFor(s, KEY, "v1")).toEqual(k(25_001, 50_000, "v1"));
    expect(knowledgeFor(s, KEY, "v2")).toEqual(k(0, 120_000, "v2"));
  });

  it("is undefined for an undeclared secret", () => {
    expect(knowledgeFor(base(), "nope", "v1")).toBeUndefined();
  });
});

describe("revealedMillibits", () => {
  it("matches the demo: 2.26 of 2.58 bits", () => {
    expect(revealedMillibits(secret, k(25_001, 50_000))).toBe(2263);
    expect(displayBits(revealedMillibits(secret, k(25_001, 50_000)))).toBe("2.26");
    expect(displayBits(maxRevealedMillibits(secret))).toBe("2.58");
  });

  it("is 0 before anything is revealed and 1000 after halving", () => {
    expect(revealedMillibits(secret, k(0, 120_000))).toBe(0);
    expect(revealedMillibits({ ...secret, hi: 7, floor: 1 }, k(0, 3))).toBe(1000);
  });
});

describe("reseal", () => {
  const learned = (): State => ({ ...base(), knowledge: { [KEY]: k(25_001, 50_000) } });

  it("lets the owner reset knowledge and logs RESEALED", () => {
    for (const actor of ["@finops", "@cfo"]) {
      const r = reseal(learned(), KEY, actor, 5);
      expect(r.ok).toBe(true);
      expect(r.state.knowledge[KEY]).toBeUndefined();
      expect(r.state.chain.at(-1)?.type).toBe("RESEALED");
      expect(verifyChain(r.state.chain)).toBe(true);
    }
  });

  it("refuses everyone else and leaves the state unchanged", () => {
    const s = learned();
    const r = reseal(s, KEY, "@ben", 5);
    expect(r.ok).toBe(false);
    expect(r.state).toBe(s);
    expect(reseal(s, "nope", "@finops", 5).ok).toBe(false);
  });
});
