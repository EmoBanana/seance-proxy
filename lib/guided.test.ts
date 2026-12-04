import { describe, expect, it } from "vitest";
import { syncGuided, type Guided } from "./guided";

const now = () => 7000;

describe("syncGuided", () => {
  it("adopts the epoch when the tour has none, keeping what was rung", () => {
    const before: Guided = { rung: ["attack-1", "attack-2"], since: 10 };
    expect(syncGuided(before, "A", now)).toEqual({ guided: { rung: ["attack-1", "attack-2"], since: 10, epoch: "A" }, restarted: false });
  });

  it("restarts the tour when the epoch differs", () => {
    const before: Guided = { rung: ["attack-1", "attack-2", "attack-3"], since: 10, epoch: "A" };
    expect(syncGuided(before, "B", now)).toEqual({ guided: { rung: [], since: 7000, epoch: "B" }, restarted: true });
  });

  it("leaves a tour with the same epoch alone", () => {
    const before: Guided = { rung: ["attack-1"], epoch: "A" };
    const out = syncGuided(before, "A", now);
    expect(out.restarted).toBe(false);
    expect(out.guided).toBe(before);
  });
});
