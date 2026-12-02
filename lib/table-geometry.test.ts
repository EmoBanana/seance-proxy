import { describe, expect, it } from "vitest";
import { parallelIndex, seatPositions, threadPath, TABLE } from "./table-geometry";

describe("table geometry", () => {
  it("puts the first seat at the top and spreads seats round the table", () => {
    const s = seatPositions(6);
    expect(s[0]!.x).toBeCloseTo(TABLE.cx, 6);
    expect(s[0]!.y).toBeLessThan(TABLE.cy);
    expect(new Set(s.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(6);
  });
  it("a dead thread is a straight line, a live one a curve", () => {
    const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
    expect(threadPath(a, b, 0, true).d).toBe("M 0 0 L 100 0");
    expect(threadPath(a, b, 0).d).toContain(" Q ");
  });
  it("parallel lines get different offsets", () => {
    expect([0, 1, 2, 3, 4].map(parallelIndex)).toEqual([0, 1, -1, 2, -2]);
  });
});
