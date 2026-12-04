import { describe, expect, it } from "vitest";
import { fadeEdges } from "./use-edge-fade";

describe("fadeEdges", () => {
  it("fits: no fade on either edge", () => {
    expect(fadeEdges(0, 400, 400)).toEqual({ left: false, right: false });
    expect(fadeEdges(0, 400, 401)).toEqual({ left: false, right: false }); // within the 2px tolerance
  });
  it("at the start: right only", () => {
    expect(fadeEdges(0, 390, 620)).toEqual({ left: false, right: true });
  });
  it("in the middle: both edges", () => {
    expect(fadeEdges(100, 390, 620)).toEqual({ left: true, right: true });
  });
  it("at the end: left only", () => {
    expect(fadeEdges(230, 390, 620)).toEqual({ left: true, right: false });
  });
});
