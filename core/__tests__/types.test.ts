import { describe, expect, it } from "vitest";
import { appendTicket, verifyChain } from "../audit";
import { allowedAnswersSchema, emptyState, isValidSecret, secretSchema } from "../types";
import type { Secret, Ticket } from "../types";

const secret = (over: Partial<Secret> = {}): Secret => ({
  key: "finops.q4.tools.remaining_rm",
  owner: "@finops",
  label: "Tools budget left",
  lo: 0,
  hi: 120_000,
  floor: 20_000,
  ...over,
});

describe("Secret validity", () => {
  it("accepts hi - lo + 1 >= floor > 0", () => {
    expect(isValidSecret(secret())).toBe(true);
    expect(isValidSecret(secret({ lo: 0, hi: 9, floor: 10 }))).toBe(true);
    expect(secretSchema.safeParse(secret()).success).toBe(true);
  });

  it("rejects floors that are zero, negative or larger than the range", () => {
    expect(isValidSecret(secret({ floor: 0 }))).toBe(false);
    expect(isValidSecret(secret({ floor: -5 }))).toBe(false);
    expect(isValidSecret(secret({ lo: 0, hi: 9, floor: 11 }))).toBe(false);
    expect(isValidSecret(secret({ lo: 10, hi: 5, floor: 1 }))).toBe(false);
    expect(secretSchema.safeParse(secret({ floor: 200_000 })).success).toBe(false);
  });

  it("rejects non-integer values", () => {
    expect(isValidSecret(secret({ lo: 0.5 }))).toBe(false);
  });
});

describe("allowed answers", () => {
  it("allows digits and rejects lowercase, spaces and bad counts", () => {
    expect(allowedAnswersSchema.safeParse(["QUOTE_RM12K", "QUOTE_RM15K"]).success).toBe(true);
    expect(allowedAnswersSchema.safeParse(["A1", "B2"]).success).toBe(true);
    expect(allowedAnswersSchema.safeParse(["YES", "no"]).success).toBe(false);
    expect(allowedAnswersSchema.safeParse(["YES NO", "NO"]).success).toBe(false);
    expect(allowedAnswersSchema.safeParse(["1ST", "NO"]).success).toBe(false);
    expect(allowedAnswersSchema.safeParse(["YES"]).success).toBe(false);
    expect(allowedAnswersSchema.safeParse(Array.from({ length: 17 }, (_, i) => `V${i}`)).success).toBe(false);
  });
});

describe("tickets mirror evidence and reasons", () => {
  const ev = [{ file: "q4-budget.csv", locator: "row 3", sha256: "ab".repeat(32) }];
  const chain = appendTicket([], "DELIVERED", { evidence: ev, reasons: ["FLOOR", "PROBE"] }, 1);

  it("copies them to the ticket and verifies", () => {
    expect(chain[0]?.evidence).toEqual(ev);
    expect(chain[0]?.reasons).toEqual(["FLOOR", "PROBE"]);
    expect(verifyChain(chain)).toBe(true);
  });

  it("detects tampering with the mirrored fields", () => {
    const t = chain[0] as Ticket;
    expect(verifyChain([{ ...t, reasons: ["PROBE"] }])).toBe(false);
    const { evidence: _drop, ...noEvidence } = t;
    expect(verifyChain([noEvidence])).toBe(false);
  });
});

describe("emptyState", () => {
  it("has the part 2 fields", () => {
    expect(emptyState()).toMatchObject({ secrets: {}, knowledge: {}, cache: {}, sealed: { everyone: [], byJack: {} } });
  });
});
