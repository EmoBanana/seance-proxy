import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { JACKS, line } from "../components/test-fixtures";
import {
  TAG, bezierPoint, callerDim, cordPath, cordStyle, costNote, defaultFocus, defaultSelection, findJack, focusOf, lampOf, layoutBoard, orderCallers, overlaps, panelOfAgent, panelsOf, placeTags, slotX, visualOf, worstOf, type Box,
} from "./board";
import type { Jack, LineView } from "./types";

const vault = (id: string, over: Partial<Jack> = {}): Jack => ({ id: `@${id}`, name: id, kind: "team", answeredBy: "vault", tags: [`@${id}`], ...over });
const vaults = (n: number, over: Partial<Jack> = {}): Jack[] => Array.from({ length: n }, (_, i) => vault(`v${i + 1}`, over));
const L = (id: string, from: string, to: string, status: LineView["status"] = "OPEN", over: Partial<LineView> = {}): LineView => line({ id, from: `@${from}`, to: `@${to}`, status, ...over });

describe("slots", () => {
  it("one slot sits in the middle, the rest are spread from 100 to 1000", () => {
    expect(slotX(0, 1)).toBe(550);
    expect([0, 1].map((k) => slotX(k, 2))).toEqual([100, 1000]);
    expect([0, 1, 2].map((k) => slotX(k, 3))).toEqual([100, 550, 1000]);
    expect(Array.from({ length: 7 }, (_, k) => slotX(k, 7))).toEqual([100, 250, 400, 550, 700, 850, 1000]);
  });

  it("agents get a slot each plus one spare plate at the end", () => {
    const l = layoutBoard(vaults(3), []);
    expect([...l.agentX.values()]).toEqual([100, 400, 700]);
    expect(l.spareAgentX).toBe(1000);
  });

  it("callers get a slot each, then the spare plate", () => {
    const agents = vaults(1);
    const l = layoutBoard(agents, [L("a", "ana", "v1"), L("b", "ben", "v1")]);
    expect(l.callers.map((c) => c.x)).toEqual([100, 550]);
    expect(l.whitelistX).toBe(1000);
    expect(l.overflow).toBeUndefined();
  });

  it("shows five callers and folds the rest into one overflow jack before the spare plate", () => {
    const callers = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"];
    const lines = callers.map((c, i) => L(`l${i}`, c, "v1", "OPEN", { approvedAt: 100 - i }));
    const l = layoutBoard(vaults(2), lines);
    expect(l.callers.map((c) => c.jack)).toEqual(["@c1", "@c2", "@c3", "@c4", "@c5"]);
    expect(l.overflow?.jacks).toEqual(["@c6", "@c7"]);
    expect(l.callers.map((c) => c.x).concat(l.overflow!.x, l.whitelistX)).toEqual([100, 250, 400, 550, 700, 850, 1000]);
    expect(l.cords).toHaveLength(5);
    expect(l.trunks).toEqual([expect.objectContaining({ to: "@v1", count: 2, fx: l.overflow!.x })]);
  });

  it("orders callers by latest activity, most recent first", () => {
    const lines = [L("a", "ana", "v1"), L("b", "ben", "v1"), L("c", "cy", "v1")];
    expect(orderCallers(lines, new Map([["a", 5], ["b", 50], ["c", 20]]))).toEqual(["@ben", "@cy", "@ana"]);
    expect(orderCallers(lines)).toEqual(["@ana", "@ben", "@cy"]);
  });

  it("does not draw closed lines", () => {
    const l = layoutBoard(vaults(1), [L("a", "ana", "v1", "CLOSED"), L("b", "ben", "v1", "DEAD")]);
    expect(l.cords.map((c) => c.line.id)).toEqual(["b"]);
  });

  it("draws a cord as one cubic from the caller socket to the jack socket", () => {
    expect(cordPath(300, 700)).toBe("M 300 330 C 300 229, 700 229, 700 128");
  });
});

describe("panels", () => {
  it("six agents or fewer: one board and no tabs", () => {
    expect(panelsOf(vaults(6))).toMatchObject({ tabs: false, panels: [{ agents: expect.any(Array) }] });
    expect(panelsOf(vaults(6)).panels).toHaveLength(1);
  });

  it("more than six: grouped by the panel field, else by kind", () => {
    const agents = [...vaults(3, { panel: "Engineering" }), ...vaults(2).map((j, i) => ({ ...j, id: `@w${i}` })), vault("fam1", { answeredBy: "familiar", kind: "person" }), vault("fam2", { answeredBy: "familiar", kind: "person" })];
    const { panels, tabs } = panelsOf(agents);
    expect(tabs).toBe(true);
    expect(panels.map((p) => [p.name, p.agents.length])).toEqual([["Engineering", 3], ["Team vaults", 2], ["Familiars", 2]]);
  });

  it("splits a panel of more than six into Name I, Name II, Name III", () => {
    const { panels } = panelsOf(vaults(13));
    expect(panels.map((p) => [p.name, p.agents.length])).toEqual([["Team vaults I", 6], ["Team vaults II", 6], ["Team vaults III", 1]]);
    expect(new Set(panels.map((p) => p.key)).size).toBe(3);
  });

  it("finds the panel of an agent", () => {
    const { panels } = panelsOf(vaults(13));
    expect(panelOfAgent(panels, "@v8")?.name).toBe("Team vaults II");
    expect(panelOfAgent(panels, "@nobody")).toBeUndefined();
  });
});

describe("tags", () => {
  it("sits on the curve at the first step that fits", () => {
    const l = layoutBoard(vaults(2), [L("a", "ana", "v1")]);
    const tags = placeTags(l.cords.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), l.obstacles);
    expect(tags.get("a")?.t).toBe(0.25);
    const p = bezierPoint(l.cords[0]!.fx, l.cords[0]!.tx, 0.25);
    expect(tags.get("a")).toMatchObject({ x: p.x, y: p.y });
  });

  it("moves along the cord when an earlier tag is in the way, and gives up when nothing fits", () => {
    const same = [{ id: "a", fx: 300, tx: 300 }, { id: "b", fx: 300, tx: 300 }];
    const tags = placeTags(same, []);
    expect(tags.get("a")?.t).toBe(0.25);
    expect(tags.get("b")?.t).toBeGreaterThan(0.25);
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, fx: 300, tx: 300 }));
    expect(placeTags(many, []).size).toBeLessThan(12);
  });

  it("rotates every tag by -4 to +4 degrees", () => {
    const l = layoutBoard(vaults(4), ["a", "b", "c", "d"].map((c, i) => L(c, c, `v${i + 1}`)));
    for (const p of placeTags(l.cords.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), l.obstacles).values()) expect(Math.abs(p.rot)).toBeLessThanOrEqual(4);
  });

  it("never overlaps another tag, a nameplate or a socket (random boards)", () => {
    const status = fc.constantFrom<LineView["status"]>("OPEN", "REQUESTED", "POSSESSED", "DEAD");
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.array(fc.tuple(fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 5 }), status), { minLength: 1, maxLength: 30 }), (n, raw) => {
        const agents = vaults(n);
        const lines = raw.map(([c, a, st], i) => L(`l${i}`, `c${c}`, `v${(a % n) + 1}`, st));
        const layout = layoutBoard(agents, lines);
        const placed = [...placeTags(layout.cords.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), layout.obstacles).values()];
        const boxes: Box[] = placed.map((p) => ({ x: p.x, y: p.y, ...TAG }));
        for (let i = 0; i < boxes.length; i++) {
          for (const o of layout.obstacles) expect(overlaps(boxes[i]!, o)).toBe(false);
          for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i]!, boxes[j]!)).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe("cord style and focus", () => {
  it.each([
    ["live", "#8BFFCB", undefined, "ecto", undefined],
    ["waiting", "#FFB547", "10 9", undefined, "flow"],
    ["possessed", "#FF5A6A", undefined, "possessed", "flicker"],
    ["dead", "#6B6F7A", undefined, undefined, undefined],
  ] as const)("a %s cord is %s", (v, stroke, dash, filter, anim) => {
    const s = cordStyle(v, { selected: false, focus: null });
    expect(s).toMatchObject({ stroke, dash, filter, anim, opacity: 0.55 });
  });

  it("open cords are 4px, 6px when selected, and carry the spirit current; dead ones are flat", () => {
    expect(cordStyle("live", { selected: false, focus: null })).toMatchObject({ width: 4, current: 0.6 });
    expect(cordStyle("live", { selected: true, focus: null })).toMatchObject({ width: 6, opacity: 1, current: 0.95 });
    expect(cordStyle("dead", { selected: true, focus: null }).current).toBe(0);
    expect(cordStyle("waiting", { selected: false, focus: null }).current).toBe(0);
  });

  it("maps line status to a cord, and closed lines to none", () => {
    expect(["OPEN", "REQUESTED", "POSSESSED", "DEAD", "CLOSED"].map((s) => visualOf(s as LineView["status"]))).toEqual(["live", "waiting", "possessed", "dead", null]);
  });

  it("focus: the jack's cords at full strength, every other cord at 20% with no glow or current", () => {
    expect(focusOf("@v1", "@v1")).toBe("in");
    expect(focusOf("@v1", "@v2")).toBe("out");
    expect(focusOf(null, "@v2")).toBeNull();
    expect(cordStyle("live", { selected: false, focus: "in" })).toMatchObject({ opacity: 1, current: 0.95, filter: "ecto" });
    expect(cordStyle("live", { selected: false, focus: "out" })).toMatchObject({ opacity: 0.2, current: 0, filter: undefined });
  });

  it("callers without a cord to the focused jack sit at 55%", () => {
    const ls = [{ to: "@v1" }];
    expect(callerDim(null, ls)).toBe(1);
    expect(callerDim("@v1", ls)).toBe(1);
    expect(callerDim("@v2", ls)).toBe(0.55);
  });

  it("a panel that draws more than 8 cords starts on the jack with the most waiting or possessed lines", () => {
    const cord = (id: string, to: string, status: LineView["status"]) => ({ line: L(id, "c", to, status) });
    const eight = Array.from({ length: 8 }, (_, i) => cord(`a${i}`, "v1", "OPEN"));
    expect(defaultFocus(eight)).toBeNull();
    const nine = [...eight, cord("w1", "v2", "REQUESTED"), cord("w2", "v2", "POSSESSED")];
    expect(defaultFocus(nine)).toBe("@v2");
    expect(defaultFocus([...eight, cord("x", "v3", "OPEN")])).toBe("@v1");
  });

  it("lamps: possessed beats waiting beats live; an approval lights the lamp", () => {
    expect(worstOf(["live", "dead"])).toBe("live");
    expect(worstOf(["live", "waiting", "possessed"])).toBe("possessed");
    const ls = [L("a", "ana", "v1"), L("b", "ben", "v1", "REQUESTED"), L("c", "cy", "v2", "POSSESSED")];
    expect(lampOf("@v1", ls)).toBe("waiting");
    expect(lampOf("@v2", ls)).toBe("possessed");
    expect(lampOf("@v3", ls)).toBe("live");
    expect(lampOf("@v3", ls, [{ callId: "c", to: "@v3", from: "@ana" }])).toBe("waiting");
  });
});

describe("search and selection", () => {
  const agents = JACKS.filter((j) => j.answeredBy !== "none");
  it("rings a jack by name, id or tag", () => {
    expect(findJack("fin", agents, JACKS, [])).toBe("@finops");
    expect(findJack("@infra", agents, JACKS, [])).toBe("@devops");
    expect(findJack("security", agents, JACKS, [])).toBe("@secops");
    expect(findJack("nobody", agents, JACKS, [])).toBeUndefined();
    expect(findJack("  ", agents, JACKS, [])).toBeUndefined();
  });
  it("rings a caller by finding the jack it rings", () => {
    expect(findJack("ana", agents, JACKS, [L("a", "ana", "devops")])).toBe("@devops");
  });
  it("selects the most recently active open line first", () => {
    const ls = [L("a", "ana", "v1", "OPEN"), L("b", "ben", "v1", "OPEN"), L("c", "cy", "v1", "REQUESTED")];
    expect(defaultSelection(ls, new Map([["a", 1], ["b", 9]]))).toBe("b");
    expect(defaultSelection([L("c", "cy", "v1", "REQUESTED")], new Map())).toBe("c");
    expect(defaultSelection([], new Map())).toBeUndefined();
  });
});

describe("the log₂ note on the patch card", () => {
  it("open: spends log₂ 5 = 2.32 bits, so 9 more replies", () => {
    expect(costNote(line({ status: "OPEN", allowedAnswers: ["A", "B", "C", "D", "E"], bitsLeftMillibits: 21670 }))).toBe("Each reply spends log₂ 5 = 2.32 bits, so 9 more replies before it hangs up.");
  });
  it("requested: will spend, once the line opens", () => {
    expect(costNote(line({ status: "REQUESTED", allowedAnswers: ["YES", "NO"], bitsLeftMillibits: 4000 }))).toBe("Each reply will spend log₂ 2 = 1.00 bits, so 4 replies once the line opens.");
  });
  it("possessed: nothing travels until the crypt releases it", () => {
    expect(costNote(line({ status: "POSSESSED" }))).toBe("Quarantined. Nothing travels on this line until an owner releases it from the crypt.");
  });
  it("one reply left reads in the singular", () => {
    expect(costNote(line({ status: "OPEN", allowedAnswers: ["YES", "NO"], bitsLeftMillibits: 1000 }))).toBe("Each reply spends log₂ 2 = 1.00 bits, so 1 more reply before it hangs up.");
  });
});
