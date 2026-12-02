// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { revealedGeometry } from "@/lib/revealed";
import { RevealedBar } from "./revealed-bar";

const tools = {
  label: "Tools budget left (Q4)",
  declared: { lo: 0, hi: 120000 },
  anyoneCouldKnow: { lo: 25001, hi: 50000, size: 25000 },
  floor: 20000,
  revealedBits: "2.26",
  maxBits: "2.58",
};
const SENTENCE = "Anyone could know: RM25,001–50,000 · floor RM20,000 · 2.26 of 2.58 bits revealed";

describe("RevealedBar", () => {
  it("shows the sentence and uses it as the accessible name of the bar", () => {
    render(<RevealedBar secret={tools} />);
    expect(screen.getByTestId("revealed-text")).toHaveTextContent(SENTENCE);
    expect(screen.getByRole("img", { name: SENTENCE })).toBeInTheDocument();
  });

  it("lights the segment 25,001–50,000 of a 0–120,000 track", () => {
    render(<RevealedBar secret={tools} />);
    const seg = screen.getByTestId("revealed-segment");
    expect(parseFloat(seg.style.left)).toBeCloseTo((25001 / 120001) * 100, 3);
    expect(parseFloat(seg.style.width)).toBeCloseTo((25000 / 120001) * 100, 3);
  });

  it("draws the floor bracket from the segment's start, floor wide", () => {
    render(<RevealedBar secret={tools} />);
    const b = screen.getByTestId("revealed-bracket");
    expect(b.style.left).toBe(screen.getByTestId("revealed-segment").style.left);
    expect(parseFloat(b.style.width)).toBeCloseTo((20000 / 120001) * 100, 3);
  });

  it("with nothing revealed the lit segment fills the track and the bracket stays inside it", () => {
    const g = revealedGeometry({ ...tools, anyoneCouldKnow: { lo: 0, hi: 120000, size: 120001 } });
    expect(g.segmentLeft).toBe(0);
    expect(g.segmentWidth).toBeCloseTo(100, 6);
    expect(g.bracketLeft + g.bracketWidth).toBeLessThanOrEqual(100);
  });

  it("never lets the bracket run past the end of the track", () => {
    const g = revealedGeometry({ ...tools, anyoneCouldKnow: { lo: 110000, hi: 120000, size: 10001 }, floor: 50000 });
    expect(g.bracketLeft + g.bracketWidth).toBeLessThanOrEqual(100);
  });
});
