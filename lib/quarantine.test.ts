import { describe, expect, it } from "vitest";
import { jurorNote, reasonsFor } from "./quarantine";
import type { CallResult, SecretView } from "./types";

const tools = { label: "Tools budget left (Q4)", floor: 20000, narrowedBy: [{ lineId: "line-ben-finops", from: "@ben", at: 1, bits: "1.58", chargedMillibits: 1585 }] } as SecretView;

describe("quarantine reasons", () => {
  it("words the probe and the floor", () => {
    const line = { id: "line-ben-finops", possession: { at: 1, reasons: ["FLOOR", "PROBE"] as ("FLOOR" | "PROBE")[], narrowing: { count: 3, minutes: 4 } } };
    expect(reasonsFor(line, [tools])).toEqual([
      { code: "FLOOR", text: "any answer would pin the tools budget tighter than RM20,000" },
      { code: "PROBE", text: "3 narrowing questions in 4 minutes" },
    ]);
  });
  it("falls back to plain sentences for a viewer without secrets", () => {
    const line = { id: "x", possession: { at: 1, reasons: ["FLOOR", "PROBE"] as ("FLOOR" | "PROBE")[] } };
    expect(reasonsFor(line, []).map((r) => r.text)).toEqual(["any answer would pin a secret tighter than its floor", "Several narrowing questions in a short time"]);
  });
  it("says 1 minute, not 1 minutes", () => {
    expect(reasonsFor({ id: "x", possession: { at: 1, reasons: ["PROBE"], narrowing: { count: 3, minutes: 1 } } }, [])[0]!.text).toBe("3 narrowing questions in 1 minute");
  });
  it("has no reasons for a line that is not possessed", () => {
    expect(reasonsFor({ id: "x" }, [])).toEqual([]);
  });
  it("finds the latest suspicious juror note for the line", () => {
    const r = (lineId: string, verdict: string, reason: string, updatedAt: number) => ({ lineId, juror: { verdict, reason, by: "rules" }, updatedAt }) as CallResult;
    expect(jurorNote("L", [r("L", "OK", "fine", 9), r("L", "SUSPICIOUS", "old", 1), r("L", "SUSPICIOUS", "new", 2), r("M", "SUSPICIOUS", "other", 3)])).toBe("new");
    expect(jurorNote("L", [])).toBeUndefined();
  });
});
