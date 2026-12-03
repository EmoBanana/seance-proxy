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

import { barycentreOrder, bezierPoint, boxSizes, PX, W, callerDim, cordPath, cordStyle, hotAgent, layoutBoard, orderCallers, panelsOf, placeTags, slotX } from "./board";
import { bestCellOf, whitelistOf } from "./patchbay";
import { line } from "../components/test-fixtures";
import type { Jack, LineView } from "./types";

const vault = (id: string): Jack => ({ id: `@${id}`, name: id, kind: "team", answeredBy: "vault", tags: [`@${id}`] });
const L = (id: string, from: string, to: string, status: LineView["status"] = "OPEN", over: Partial<LineView> = {}): LineView => line({ id, from: `@${from}`, to: `@${to}`, status, ...over });

describe("the cord board geometry", () => {
  it("spreads slots from 100 to 1000 and draws a cord as one cubic", () => {
    expect([0, 1, 2].map((k) => slotX(k, 3))).toEqual([100, 550, 1000]);
    expect(cordPath(300, 700)).toBe("M 300 330 C 300 229, 700 229, 700 128");
  });
  it("orders callers by the mean x of the agents they ring, ties by latest activity", () => {
    const agents = [vault("a"), vault("b"), vault("c")];
    const lines = [L("1", "zed", "a"), L("2", "amy", "c"), L("3", "bob", "b"), L("4", "cat", "b")];
    const act = new Map([["3", 1], ["4", 9]]);
    const l = layoutBoard(agents, lines, act);
    expect(l.callers.map((c) => c.jack)).toEqual(["@zed", "@cat", "@bob", "@amy"]);
    expect(barycentreOrder(["@amy", "@zed"], lines, l.agentX)).toEqual(["@zed", "@amy"]);
  });
  it("gives five callers a slot and folds the rest into +N more", () => {
    const lines = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"].map((c, i) => L(`l${i}`, c, "a", "OPEN", { approvedAt: 100 - i }));
    const l = layoutBoard([vault("a")], lines);
    expect(l.callers).toHaveLength(5);
    expect(l.overflow?.jacks).toEqual(["@c6", "@c7"]);
    expect(orderCallers(lines.slice(0, 2))).toEqual(["@c1", "@c2"]);
  });
  it("places tags only for the cords given, at most ±2° and clear of plates", () => {
    const agents = [vault("a"), vault("b")];
    const l = layoutBoard(agents, [L("1", "x", "a"), L("2", "y", "b")]);
    const only = l.cords.filter((c) => c.line.to === "@a");
    const tags = placeTags(only.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), l.obstacles);
    expect([...tags.keys()]).toEqual(["1"]);
    for (const t of tags.values()) expect(Math.abs(t.rot)).toBeLessThanOrEqual(2);
    expect(bezierPoint(100, 100, 0).y).toBe(330);
  });
  it("dims cords of other agents: .35, under-stroke .25, no glow, faint current; focused ones glow", () => {
    const dim = cordStyle("live", { selected: false, focused: false });
    expect(dim).toMatchObject({ opacity: 0.35, shade: 0.25, filter: undefined, current: 0.3 });
    expect(cordStyle("live", { selected: false, focused: true })).toMatchObject({ opacity: 1, filter: "ecto", current: 0.95 });
    expect(cordStyle("possessed", { selected: false, focused: true }).filter).toBe("possessed");
    expect(cordStyle("waiting", { selected: false, focused: true }).anim).toBe("flow");
    expect(cordStyle("waiting", { selected: false, focused: false }).anim).toBeUndefined();
  });
  it("dims callers without a cord to the focus to 55%", () => {
    expect(callerDim("@a", [{ to: "@b" }])).toBe(0.55);
    expect(callerDim("@a", [{ to: "@a" }])).toBe(1);
  });
  it("focus falls to the agent with the most waiting or possessed lines, else the first", () => {
    const agents = [vault("a"), vault("b")];
    expect(hotAgent(agents, [L("1", "x", "b", "REQUESTED")])).toBe("@b");
    expect(hotAgent(agents, [L("1", "x", "b")])).toBe("@a");
  });
  it("panels: one board up to six agents, tabs above", () => {
    expect(panelsOf([vault("a")]).tabs).toBe(false);
    expect(panelsOf(Array.from({ length: 8 }, (_, i) => vault(`v${i}`))).tabs).toBe(true);
  });
  it("the plate click picks a waiting request, then a familiar approval, then the latest line, else nothing", () => {
    const base = { requests: [], owns: [], approvals: [], lines: [L("1", "x", "a", "OPEN", { approvedAt: 1 }), L("2", "y", "a", "OPEN", { approvedAt: 5 })] };
    expect(bestCellOf("@a", base)).toBe("@y|@a");
    expect(bestCellOf("@a", { ...base, activity: new Map([["1", 9]]) })).toBe("@x|@a");
    const req = L("3", "z", "a", "REQUESTED");
    expect(bestCellOf("@a", { ...base, requests: [req], owns: ["@a"], lines: [...base.lines, req] })).toBe("@z|@a");
    expect(bestCellOf("@b", base)).toBeUndefined();
  });
  it("the whitelist orders waiting, possessed, open, dead, closed, then name", () => {
    const ls = [L("1", "a", "t", "CLOSED"), L("2", "b", "t", "OPEN"), L("3", "c", "t", "REQUESTED"), L("4", "d", "t", "POSSESSED"), L("5", "e", "t", "DEAD")];
    expect(whitelistOf("@t", ls, (id) => id).map((l) => l.id)).toEqual(["3", "4", "2", "5", "1"]);
  });
});

describe("tag boxes follow the rendered size (spec 9)", () => {
  it("converts the pixel boxes to viewBox units with u = 1100 / faceWidth", () => {
    const b = boxSizes(550); // u = 2
    expect(b.nameplate).toEqual({ w: PX.nameplate.w * 2, h: PX.nameplate.h * 2 });
    expect(b.socket).toEqual({ w: 72, h: 72 });
    expect(b.tag).toEqual({ w: 224, h: 52 });
    const wide = boxSizes(1100); // u = 1
    expect(wide.nameplate).toEqual({ w: 118, h: 36 });
    expect(wide.tag).toEqual({ w: 112, h: 26 });
    expect(PX.nameplate).toEqual({ w: 118, h: 36 });
    expect(PX.socket).toEqual({ w: 36, h: 36 });
    expect(PX.tag).toEqual({ w: 112, h: 26 });
    expect(W).toBe(1100);
  });
  it("falls back to the fixed boxes while the face has no width", () => {
    expect(boxSizes(undefined).tag).toEqual({ w: 120, h: 34 });
    expect(boxSizes(0).nameplate).toEqual({ w: 150, h: 46 });
  });
  it("puts obstacles and tags in those units, so a narrower face blocks more of the board", () => {
    const agents = [vault("a"), vault("b")];
    const lines = [L("1", "x", "a")];
    const narrow = layoutBoard(agents, lines, new Map(), boxSizes(620));
    const wide = layoutBoard(agents, lines, new Map(), boxSizes(1100));
    expect(narrow.obstacles[0]!.w).toBeCloseTo(118 * (1100 / 620));
    expect(wide.obstacles[0]!.w).toBeCloseTo(118);
    const one = wide.cords.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx }));
    const t = placeTags(one, wide.obstacles, boxSizes(1100).tag);
    expect(t.size).toBe(1);
  });
});
