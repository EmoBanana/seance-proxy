import { describe, expect, it } from "vitest";
import { JACKS, line, result } from "../components/test-fixtures";
import {
  bitsLine, buildBay, cellLabel, cellLook, defaultSelection, firstPos, lineOfPair, matchesFilter, matchesSearch, moveFocus, panelModeOf, searchBay, statusWord, waitingFor,
  type Bay,
} from "./patchbay";
import type { Jack, LineView } from "./types";

const L = (id: string, from: string, to: string, status: LineView["status"] = "OPEN", over: Partial<LineView> = {}): LineView => line({ id, from: `@${from}`, to: `@${to}`, status, ...over });
const vault = (id: string, over: Partial<Jack> = {}): Jack => ({ id: `@${id}`, name: id, kind: "team", answeredBy: "vault", tags: [`@${id}`], ...over });
const person = (id: string): Jack => ({ id: `@${id}`, name: id, kind: "person", answeredBy: "none", tags: [] });

describe("the grid from state", () => {
  const lines = [L("a", "ana", "finops", "REQUESTED"), L("b", "ben", "finops", "POSSESSED"), L("c", "ana", "devops"), L("d", "ben", "wenn", "CLOSED")];

  it("columns are the answering jacks, vaults and familiars, with their kind", () => {
    const bay = buildBay({ jacks: JACKS, lines });
    expect(bay.columns.map((c) => `${c.name}:${c.kind}`)).toEqual(["Wenn:Familiar", "FinOps:Vault", "SecOps:Vault", "DevOps:Vault"]);
    expect(bay.groups).toBeNull();
  });

  it("rows are the callers that have any line, and nobody else", () => {
    const bay = buildBay({ jacks: JACKS, lines });
    expect(bay.rows.map((r) => r.name)).toEqual(["Ana", "Ben"]);
    expect(bay.cells).toHaveLength(2);
    expect(bay.cells[0]).toHaveLength(4);
  });

  it("adds the viewer's own jack when the viewer is a person, first, and not for a team or Admin", () => {
    expect(buildBay({ jacks: JACKS, lines, viewer: "@wenn" }).rows.map((r) => r.name)).toEqual(["Wenn", "Ana", "Ben"]);
    expect(buildBay({ jacks: JACKS, lines, viewer: "@ben" }).rows.map((r) => r.name)).toEqual(["Ben", "Ana"]);
    expect(buildBay({ jacks: JACKS, lines, viewer: "@finops" }).rows.map((r) => r.name)).toEqual(["Ana", "Ben"]);
    expect(buildBay({ jacks: JACKS, lines, viewer: "admin" }).rows.map((r) => r.name)).toEqual(["Ana", "Ben"]);
  });

  it("a caller never meets itself: that cell is a hole", () => {
    const bay = buildBay({ jacks: JACKS, lines, viewer: "@wenn" });
    expect(bay.cells[0]![0]).toBeNull();
    expect(bay.cells[0]![1]).not.toBeNull();
  });

  it("a cell holds the line for its pair, keyed from|to, and an empty one holds none", () => {
    const bay = buildBay({ jacks: JACKS, lines });
    const ana = bay.cells[0]!;
    expect(ana[1]!.key).toBe("@ana|@finops");
    expect(ana[1]!.line?.id).toBe("a");
    expect(ana[2]!.line).toBeUndefined();
    expect(ana[3]!.line?.id).toBe("c");
  });

  it("row subtitles read '3 lines · 2 live', skipping closed lines", () => {
    const more = [...lines, L("e", "ana", "secops"), L("f", "ana", "wenn", "DEAD")];
    const bay = buildBay({ jacks: JACKS, lines: more });
    expect(bay.rows[0]!.sub).toBe("4 lines · 2 live");
    expect(bay.rows[1]!.sub).toBe("1 line");
    expect(buildBay({ jacks: JACKS, lines: [], viewer: "@ana" }).rows[0]!.sub).toBe("No lines yet");
  });

  it("lamps show the worst status of the lines: possessed, then waiting, then live, then none", () => {
    const bay = buildBay({ jacks: JACKS, lines });
    expect(bay.columns.map((c) => c.lamp)).toEqual(["none", "possessed", "none", "live"]);
    expect(bay.rows.map((r) => r.lamp)).toEqual(["waiting", "possessed"]);
  });

  it("a familiar approval waiting on a jack lights its column amber", () => {
    const bay = buildBay({ jacks: JACKS, lines: [L("w", "ana", "wenn")], approvals: [{ callId: "c1", from: "@ana", to: "@wenn" }] });
    expect(bay.columns[0]!.lamp).toBe("waiting");
  });

  it("a call ringing a jack makes its column ring", () => {
    const bay = buildBay({ jacks: JACKS, lines, pending: [result({ to: "@devops", status: "PENDING" })] });
    expect(bay.columns.map((c) => c.ringing)).toEqual([false, false, false, true]);
  });

  it("several lines on one pair: the live-most one is shown, closed ones only when nothing else is", () => {
    expect(lineOfPair([L("x", "ana", "finops", "CLOSED"), L("y", "ana", "finops", "OPEN")])?.id).toBe("y");
    expect(lineOfPair([L("x", "ana", "finops", "CLOSED")])?.id).toBe("x");
    expect(lineOfPair([])).toBeUndefined();
  });

  it("is crowded above six jacks or six callers", () => {
    expect(buildBay({ jacks: JACKS, lines }).crowded).toBe(false);
    const many = Array.from({ length: 7 }, (_, i) => vault(`v${i}`));
    expect(buildBay({ jacks: many, lines: [] }).crowded).toBe(true);
    const callers = Array.from({ length: 7 }, (_, i) => person(`p${i}`));
    expect(buildBay({ jacks: [...callers, vault("v")], lines: callers.map((p, i) => L(`l${i}`, `p${i}`, "v")) }).crowded).toBe(true);
  });
});

describe("groups by panel", () => {
  const jacks = [vault("finops", { panel: "Finance" }), vault("secops", { panel: "Engineering" }), vault("tax", { panel: "Finance" }), vault("devops", { panel: "Engineering" }), vault("loose")];
  it("sorts the columns by panel in order of first appearance, with one header spanning each group", () => {
    const bay = buildBay({ jacks, lines: [] });
    expect(bay.columns.map((c) => c.name)).toEqual(["finops", "tax", "secops", "devops", "loose"]);
    expect(bay.groups).toEqual([{ name: "Finance", span: 2 }, { name: "Engineering", span: 2 }, { name: "Other", span: 1 }]);
    expect(bay.groups!.reduce((n, g) => n + g.span, 0)).toBe(bay.columns.length);
  });
  it("has no group row when no jack carries a panel", () => {
    expect(buildBay({ jacks: [vault("a"), vault("b")], lines: [] }).groups).toBeNull();
  });
});

describe("cell state to look", () => {
  it("open: a filled ecto core, 16px, with a glow", () => {
    expect(cellLook("OPEN")).toMatchObject({ kind: "open", size: 16, fill: "#8BFFCB", flicker: false });
    expect(cellLook("OPEN").glow).toContain("#8BFFCB");
  });
  it("requested: an amber 3px ring that flickers, not filled", () => {
    expect(cellLook("REQUESTED")).toMatchObject({ kind: "waiting", fill: null, ring: "#FFB547", flicker: true });
  });
  it("possessed: red, 18px, with a ×", () => {
    expect(cellLook("POSSESSED")).toMatchObject({ kind: "possessed", size: 18, fill: "#FF5A6A", mark: "×" });
  });
  it("dead: a small slate dot, 10px, no glow", () => {
    expect(cellLook("DEAD")).toMatchObject({ kind: "dead", size: 10, fill: "#6B6F7A", glow: null });
  });
  it("closed and no line: an empty socket", () => {
    expect(cellLook("CLOSED")).toMatchObject({ kind: "empty", size: 0 });
    expect(cellLook(undefined)).toMatchObject({ kind: "empty", size: 0 });
  });
  it("only the waiting core flickers", () => {
    expect((["OPEN", "REQUESTED", "POSSESSED", "DEAD", "CLOSED", undefined] as const).filter((s) => cellLook(s).flicker)).toEqual(["REQUESTED"]);
  });
  it("status words are today's: Open, Pending approval, Dead, Possessed, Closed", () => {
    expect((["OPEN", "REQUESTED", "DEAD", "POSSESSED", "CLOSED"] as const).map(statusWord)).toEqual(["Open", "Pending approval", "Dead", "Possessed", "Closed"]);
  });
  it("labels: line cells say route, status and bits; empty cells say Patch X to Y", () => {
    const bay = buildBay({ jacks: JACKS, lines: [L("a", "ana", "finops"), L("b", "ben", "finops", "REQUESTED")] });
    expect(cellLabel(bay.cells[0]![1]!)).toBe("Ana to FinOps, open, 4 of 4 bits left. Show the line.");
    expect(cellLabel(bay.cells[1]![1]!)).toBe("Ben to FinOps, pending approval. Show the line.");
    expect(cellLabel(bay.cells[0]![2]!)).toBe("Patch Ana to SecOps");
  });
  it("the bits line: '21.67 of 24 bits left · each reply spends 2.32'", () => {
    expect(bitsLine({ bitsLeft: "21.67", budgetBits: "24.00", allowedAnswers: ["A", "B", "C", "D", "E"] })).toBe("21.67 of 24 bits left · each reply spends 2.32");
    expect(bitsLine({ bitsLeft: "4.00", budgetBits: "4.00", allowedAnswers: ["YES", "NO"] })).toBe("4 of 4 bits left · each reply spends 1.00");
  });
});

describe("default selection", () => {
  const lines = [L("a", "ana", "finops", "OPEN", { approvedAt: 100 }), L("b", "ben", "secops", "OPEN", { approvedAt: 300 }), L("c", "ana", "devops", "OPEN", { approvedAt: 200 }), L("r", "ben", "finops", "REQUESTED")];
  const bay = buildBay({ jacks: JACKS, lines });
  const none = { requests: [] as LineView[], owns: [] as string[], approvals: [] };

  it("first, the first request waiting for the viewer", () => {
    expect(defaultSelection(bay, { requests: [lines[3]!], owns: ["@finops"], approvals: [{ callId: "c", from: "@ana", to: "@wenn" }] })).toBe("@ben|@finops");
  });
  it("a request the viewer cannot decide does not count", () => {
    expect(defaultSelection(bay, { requests: [lines[3]!], owns: ["@secops"], approvals: [] })).toBe("@ben|@secops");
  });
  it("second, the first familiar approval", () => {
    const b = buildBay({ jacks: JACKS, lines: [...lines, L("w", "ana", "wenn")] });
    expect(defaultSelection(b, { requests: [], owns: ["@wenn"], approvals: [{ callId: "c", from: "@ana", to: "@wenn" }] })).toBe("@ana|@wenn");
  });
  it("third, the most recently active line: by calls, else by approval time", () => {
    expect(defaultSelection(bay, none)).toBe("@ben|@secops");
    expect(defaultSelection(bay, { ...none, activity: new Map([["c", 999]]) })).toBe("@ana|@devops");
  });
  it("closed lines are chosen only when nothing else is", () => {
    const b = buildBay({ jacks: JACKS, lines: [L("x", "ana", "finops", "CLOSED", { approvedAt: 999 }), L("y", "ben", "finops", "OPEN", { approvedAt: 1 })] });
    expect(defaultSelection(b, none)).toBe("@ben|@finops");
    expect(defaultSelection(buildBay({ jacks: JACKS, lines: [L("x", "ana", "finops", "CLOSED")] }), none)).toBe("@ana|@finops");
  });
  it("falls back to the first cell, and to nothing for an empty grid", () => {
    expect(defaultSelection(buildBay({ jacks: JACKS, lines: [], viewer: "@ana" }), none)).toBe("@ana|@wenn");
    expect(defaultSelection(buildBay({ jacks: JACKS, lines: [] }), none)).toBeUndefined();
  });
  it("waitingFor names the cell the pill points at", () => {
    expect(waitingFor({ requests: [lines[3]!], owns: ["@finops"], approvals: [] })).toBe("@ben|@finops");
    expect(waitingFor(none)).toBeUndefined();
  });
});

describe("the side panel's mode", () => {
  const bay = buildBay({ jacks: JACKS, lines: [L("a", "ana", "finops", "REQUESTED"), L("b", "ana", "wenn"), L("c", "ana", "devops")] });
  const cell = (r: number, c: number) => bay.cells[r]![c]!;
  const none = { requests: [] as LineView[], owns: [] as string[], approvals: [] };
  it("a request the viewer may decide", () => {
    expect(panelModeOf(cell(0, 1), { requests: [bay.cells[0]![1]!.line!], owns: ["@finops"], approvals: [] }).mode).toBe("request");
  });
  it("the same request is only a line to someone who cannot decide it", () => {
    expect(panelModeOf(cell(0, 1), { requests: [bay.cells[0]![1]!.line!], owns: ["@ana"], approvals: [] }).mode).toBe("line");
  });
  it("a familiar approval, with its line", () => {
    const m = panelModeOf(cell(0, 0), { ...none, approvals: [{ callId: "c1", from: "@ana", to: "@wenn" }] });
    expect(m.mode).toBe("approval");
    expect(m.mode === "approval" && m.line?.id).toBe("b");
  });
  it("a line, and an empty jack", () => {
    expect(panelModeOf(cell(0, 3), none).mode).toBe("line");
    expect(panelModeOf(cell(0, 2), none).mode).toBe("empty");
  });
});

describe("filters and search", () => {
  it("All lights everything; the others light only their own status, and never an empty cell", () => {
    const open = L("a", "ana", "finops");
    expect(matchesFilter("all", undefined)).toBe(true);
    expect(matchesFilter("live", open)).toBe(true);
    expect(matchesFilter("waiting", open)).toBe(false);
    expect(matchesFilter("waiting", L("b", "ana", "finops", "REQUESTED"))).toBe(true);
    expect(matchesFilter("possessed", L("c", "ana", "finops", "POSSESSED"))).toBe(true);
    expect(matchesFilter("live", undefined)).toBe(false);
    expect(matchesFilter("live", L("d", "ana", "finops", "DEAD"))).toBe(false);
  });

  it("search matches a jack by name, id or tag, ignoring case and the @", () => {
    const finops = JACKS[3]!;
    expect(matchesSearch("fin", finops)).toBe(true);
    expect(matchesSearch("@FINANCE", finops)).toBe(true);
    expect(matchesSearch("sec", finops)).toBe(false);
    expect(matchesSearch("  ", finops)).toBe(true);
    expect(matchesSearch("zed", undefined, "Zed Co")).toBe(true);
  });

  const bay: Bay = buildBay({ jacks: JACKS, lines: [L("a", "ana", "finops"), L("b", "ana", "devops"), L("c", "ben", "secops")] });
  it("a team's name or tag keeps that column and every caller", () => {
    const b = searchBay(bay, "finance");
    expect(b.columns.map((c) => c.name)).toEqual(["FinOps"]);
    expect(b.rows.map((r) => r.name)).toEqual(["Ana", "Ben"]);
    expect(b.cells.map((r) => r.map((c) => c?.key))).toEqual([["@ana|@finops"], ["@ben|@finops"]]);
  });
  it("a caller's name keeps that row and every column", () => {
    const b = searchBay(bay, "ben");
    expect(b.rows.map((r) => r.name)).toEqual(["Ben"]);
    expect(b.columns).toHaveLength(4);
  });
  it("both sides can narrow at once, and nothing matching leaves nothing", () => {
    const both = searchBay(buildBay({ jacks: [...JACKS, vault("ben-ops")], lines: [L("a", "ana", "finops"), L("c", "ben", "secops")] }), "ben");
    expect(both.columns.map((c) => c.name)).toEqual(["ben-ops"]);
    expect(both.rows.map((r) => r.name)).toEqual(["Ben"]);
    const nothing = searchBay(bay, "zzz");
    expect(nothing.columns).toEqual([]);
    expect(nothing.rows).toEqual([]);
  });
  it("an empty search changes nothing, and groups follow the columns that stay", () => {
    expect(searchBay(bay, "")).toBe(bay);
    const g = buildBay({ jacks: [vault("a", { panel: "X" }), vault("b", { panel: "Y" }), vault("c", { panel: "Y" })], lines: [] });
    expect(searchBay(g, "b").groups).toEqual([{ name: "Y", span: 1 }]);
  });
});

describe("roving focus", () => {
  const grid = [
    ["a", "b", "c"],
    ["d", null, "f"],
    ["g", "h", "i"],
  ];
  it("arrow keys move one cell and stop at the edges", () => {
    expect(moveFocus({ r: 0, c: 0 }, "ArrowRight", grid)).toEqual({ r: 0, c: 1 });
    expect(moveFocus({ r: 0, c: 0 }, "ArrowDown", grid)).toEqual({ r: 1, c: 0 });
    expect(moveFocus({ r: 0, c: 0 }, "ArrowLeft", grid)).toEqual({ r: 0, c: 0 });
    expect(moveFocus({ r: 0, c: 0 }, "ArrowUp", grid)).toEqual({ r: 0, c: 0 });
    expect(moveFocus({ r: 2, c: 2 }, "ArrowRight", grid)).toEqual({ r: 2, c: 2 });
  });
  it("skips a hole", () => {
    expect(moveFocus({ r: 0, c: 1 }, "ArrowDown", grid)).toEqual({ r: 2, c: 1 });
    expect(moveFocus({ r: 1, c: 0 }, "ArrowRight", grid)).toEqual({ r: 1, c: 2 });
  });
  it("Home and End go to the ends of the row, and other keys do nothing", () => {
    expect(moveFocus({ r: 1, c: 2 }, "Home", grid)).toEqual({ r: 1, c: 0 });
    expect(moveFocus({ r: 0, c: 0 }, "End", grid)).toEqual({ r: 0, c: 2 });
    expect(moveFocus({ r: 0, c: 0 }, "a", grid)).toEqual({ r: 0, c: 0 });
  });
  it("the first stop is the first cell that is not a hole", () => {
    expect(firstPos([[null, "x"]])).toEqual({ r: 0, c: 1 });
    expect(firstPos([])).toBeUndefined();
  });
});
