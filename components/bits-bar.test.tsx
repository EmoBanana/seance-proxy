// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BitsBar } from "./bits-bar";

const props = { bitsLeft: "9.41", budgetBits: "12.00", bitsLeftMillibits: 9415, budgetMillibits: 12000 };

describe("BitsBar", () => {
  it('shows "9.41 of 12" and exposes a labelled meter', () => {
    render(<BitsBar {...props} />);
    expect(screen.getByText("9.41 of 12")).toBeInTheDocument();
    const m = screen.getByRole("meter", { name: "Bits left this week" });
    expect(m).toHaveAttribute("aria-valuemin", "0");
    expect(m).toHaveAttribute("aria-valuemax", "12000");
    expect(m).toHaveAttribute("aria-valuenow", "9415");
    expect(m).toHaveAttribute("aria-valuetext", "9.41 of 12 bits");
  });
  it("fills in proportion, and is empty and dead-grey when the line is out of bits", () => {
    const { rerender } = render(<BitsBar {...props} />);
    expect(screen.getByTestId("bits-fill").style.width).toMatch(/^78\.4/);
    rerender(<BitsBar bitsLeft="0.00" budgetBits="12.00" bitsLeftMillibits={0} budgetMillibits={12000} />);
    expect(screen.getByTestId("bits-fill").style.width).toBe("0%");
    expect(screen.getByTestId("bits-fill").className).toContain("bg-dead");
  });
  it("turns amber at a quarter or less", () => {
    render(<BitsBar bitsLeft="2.00" budgetBits="12.00" bitsLeftMillibits={2000} budgetMillibits={12000} />);
    expect(screen.getByTestId("bits-fill").className).toContain("bg-amber");
  });
  it("copes with a zero budget", () => {
    render(<BitsBar bitsLeft="0.00" budgetBits="0.00" bitsLeftMillibits={0} budgetMillibits={0} />);
    expect(screen.getByText("0 of 0")).toBeInTheDocument();
  });
});
