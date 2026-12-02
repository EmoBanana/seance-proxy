import fc from "fast-check";
import { describe, it } from "vitest";
import { costForCount, costMillibits } from "../bits";

// Feature: core, Property 6: Cost
describe("P6 cost", () => {
  it("is positive for n >= 2, strictly increasing with n, and 1000 for n = 2", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 16 }), (n) => {
        const here = costForCount(n);
        const next = costForCount(n + 1);
        return here > 0 && next > here && costForCount(2) === 1000;
      }),
      { numRuns: 200 },
    );
  });

  it("matches ceil(1000 * log2(n)) for any answer set", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 16 }), (n) => {
        const set = Array.from({ length: n }, (_, i) => `V${i}`);
        return costMillibits(set) === Math.ceil(1000 * Math.log2(n));
      }),
      { numRuns: 200 },
    );
  });
});
