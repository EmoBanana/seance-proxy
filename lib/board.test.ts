import { describe, expect, it } from "vitest";
import { JACKS } from "../components/test-fixtures";
import { COLOR, costBits, isAgent, isDrawn, visualOf, worstOf } from "./board";

describe("line status as the patch bay sees it", () => {
  it("maps line status to a visual, and closed lines to none", () => {
    expect(visualOf("OPEN")).toBe("live");
    expect(visualOf("REQUESTED")).toBe("waiting");
    expect(visualOf("POSSESSED")).toBe("possessed");
    expect(visualOf("DEAD")).toBe("dead");
    expect(visualOf("CLOSED")).toBeNull();
    expect(isDrawn({ status: "CLOSED" })).toBe(false);
    expect(isDrawn({ status: "DEAD" })).toBe(true);
  });
  it("has the palette from the style guide", () => {
    expect(COLOR).toEqual({ live: "#8BFFCB", waiting: "#FFB547", possessed: "#FF5A6A", dead: "#6B6F7A" });
  });
  it("the worst status: possessed beats waiting beats live, and dead never lights a lamp", () => {
    expect(worstOf(["live", "dead"])).toBe("live");
    expect(worstOf(["live", "waiting", "possessed"])).toBe("possessed");
    expect(worstOf(["live", "waiting"])).toBe("waiting");
    expect(worstOf([])).toBe("live");
  });
  it("answering jacks are vaults and familiars", () => {
    expect(JACKS.filter(isAgent).map((j) => j.name)).toEqual(["Wenn", "FinOps", "SecOps", "DevOps"]);
  });
  it("a reply costs log₂ of the allowed answers, at least one bit", () => {
    expect(costBits(2)).toBe(1);
    expect(costBits(5)).toBeCloseTo(2.32, 2);
    expect(costBits(1)).toBe(1);
  });
});
