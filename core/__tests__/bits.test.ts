import { describe, expect, it } from "vitest";
import { costMillibits, displayBits } from "../bits";

const answers = (n: number) => Array.from({ length: n }, (_, i) => `A${i}`);

describe("costMillibits", () => {
  it("is exactly 1000 for yes/no", () => expect(costMillibits(["YES", "NO"])).toBe(1000));
  it("is 1585 for three values", () => expect(costMillibits(answers(3))).toBe(1585));
  it("is 4000 for sixteen values", () => expect(costMillibits(answers(16))).toBe(4000));
});

describe("displayBits", () => {
  it("floors to two decimals", () => {
    expect(displayBits(1585)).toBe("1.58");
    expect(displayBits(10415)).toBe("10.41");
    expect(displayBits(1000)).toBe("1.00");
    expect(displayBits(0)).toBe("0.00");
  });
});
