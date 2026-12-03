// The patch bay as plain functions: which columns and rows the grid has, what each cell looks like, which cell is selected
// by default, what the filters and the search keep, and how the arrow keys move.
import { COLOR, costBits, isAgent, visualOf, type Visual } from "./board";
import { lineChip } from "./decisions";
import { nameOf, trimBits } from "./format";
import { decidable } from "./requests";
import type { Approval, CallResult, Jack, LineView } from "./types";

export type Lamp = "live" | "waiting" | "possessed" | "none";

export interface BayColumn {
  id: string;
  name: string;
  jack: Jack;
  /** "Vault" or "Familiar". */
  kind: string;
  lamp: Lamp;
  /** A call is ringing this jack right now. */
  ringing: boolean;
}

export interface BayRow {
  id: string;
  name: string;
  jack: Jack | undefined;
  lamp: Lamp;
  /** "3 lines · 2 live". */
  sub: string;
  /** The viewer's own jack, shown even without a line. */
  own: boolean;
}

export interface BayCell {
  key: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
  line?: LineView;
}

export interface Bay {
  columns: BayColumn[];
  /** Present when jacks carry a panel: one header cell per group, spanning its columns. */
  groups: { name: string; span: number }[] | null;
  rows: BayRow[];
  /** `cells[r][c]`; null where a caller meets itself. */
  cells: (BayCell | null)[][];
  /** More than 6 jacks or 6 callers: the search and the filter chips show. */
  crowded: boolean;
}

export const cellKey = (from: string, to: string): string => `${from}|${to}`;

const RANK: Record<Lamp, number> = { none: 0, live: 1, waiting: 2, possessed: 3 };
const worstLamp = (ls: readonly Lamp[]): Lamp => ls.reduce<Lamp>((m, l) => (RANK[l] > RANK[m] ? l : m), "none");
const lampOfLine = (l: LineView): Lamp => {
  const v = visualOf(l.status);
  return v === "live" ? "live" : v === "waiting" ? "waiting" : v === "possessed" ? "possessed" : "none";
};

const at = (l: LineView, activity: ReadonlyMap<string, number>): number => activity.get(l.id) ?? l.approvedAt ?? 0;

/** The line a cell shows: the live-most one (anything but closed, newest first), else the newest closed one. */
export function lineOfPair(lines: readonly LineView[], activity: ReadonlyMap<string, number> = new Map()): LineView | undefined {
  const newest = (ls: LineView[]) => [...ls].sort((a, b) => at(b, activity) - at(a, activity) || (a.id < b.id ? -1 : 1))[0];
  return newest(lines.filter((l) => l.status !== "CLOSED")) ?? newest([...lines]);
}

export interface BayInput {
  jacks: readonly Jack[];
  lines: readonly LineView[];
  approvals?: readonly Approval[];
  /** The viewer's jack id, or "admin". */
  viewer?: string | undefined;
  /** Calls ringing right now. */
  pending?: readonly Pick<CallResult, "to">[];
  activity?: ReadonlyMap<string, number>;
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

export function buildBay({ jacks, lines, approvals = [], viewer, pending = [], activity = new Map() }: BayInput): Bay {
  // columns: the answering jacks, grouped by panel when any jack carries one
  const agents = jacks.filter(isAgent);
  const paneled = agents.some((a) => a.panel?.trim());
  const groupOf = (a: Jack): string => a.panel?.trim() || "Other";
  const order: string[] = [];
  if (paneled) for (const a of agents) if (!order.includes(groupOf(a))) order.push(groupOf(a));
  const sorted = paneled ? [...agents].sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b))) : agents;
  const ringing = new Set(pending.map((p) => p.to));
  const columns: BayColumn[] = sorted.map((j) => ({
    id: j.id,
    name: j.name,
    jack: j,
    kind: j.answeredBy === "familiar" ? "Familiar" : "Vault",
    lamp: worstLamp([...lines.filter((l) => l.to === j.id).map(lampOfLine), ...(approvals.some((a) => a.to === j.id) ? (["waiting"] as Lamp[]) : [])]),
    ringing: ringing.has(j.id),
  }));
  const groups = paneled ? order.map((name) => ({ name, span: sorted.filter((a) => groupOf(a) === name).length })) : null;

  // rows: callers with any line, the viewer's own jack first when the viewer is a person
  const own = viewer ? jacks.find((j) => j.id === viewer && j.kind === "person") : undefined;
  const ids: string[] = [];
  if (own) ids.push(own.id);
  const callers = new Set(lines.map((l) => l.from));
  for (const j of jacks) if (callers.has(j.id) && !ids.includes(j.id)) ids.push(j.id);
  for (const id of callers) if (!ids.includes(id)) ids.push(id);
  const rows: BayRow[] = ids.map((id) => {
    const mine = lines.filter((l) => l.from === id && l.status !== "CLOSED");
    const live = mine.filter((l) => l.status === "OPEN").length;
    return {
      id,
      name: nameOf(jacks, id),
      jack: jacks.find((j) => j.id === id),
      lamp: worstLamp(mine.map(lampOfLine)),
      sub: mine.length === 0 ? "No lines yet" : `${plural(mine.length, "line")}${live ? ` · ${live} live` : ""}`,
      own: id === own?.id,
    };
  });

  const cells = rows.map((r) =>
    columns.map((c): BayCell | null => {
      if (r.id === c.id) return null;
      const line = lineOfPair(lines.filter((l) => l.from === r.id && l.to === c.id), activity);
      return { key: cellKey(r.id, c.id), from: r.id, to: c.id, fromName: r.name, toName: c.name, ...(line ? { line } : {}) };
    }),
  );
  return { columns, groups, rows, cells, crowded: columns.length > 6 || rows.length > 6 };
}

// ---------------------------------------------------------------------------------------------------- looks

export interface CellLook {
  kind: "open" | "waiting" | "possessed" | "dead" | "empty";
  /** Diameter of the core in px; 0 for an empty socket. */
  size: number;
  /** Filled cores have a fill; the waiting core is a ring. */
  fill: string | null;
  ring: string | null;
  glow: string | null;
  mark: string | null;
  flicker: boolean;
}

const EMPTY: CellLook = { kind: "empty", size: 0, fill: null, ring: null, glow: null, mark: null, flicker: false };

/** A cell's core by line status. Closed lines and no line at all are an empty socket. */
export function cellLook(status: LineView["status"] | undefined): CellLook {
  const v: Visual | null = status ? visualOf(status) : null;
  if (v === "live") return { kind: "open", size: 16, fill: COLOR.live, ring: null, glow: "0 0 12px #8BFFCB", mark: null, flicker: false };
  if (v === "waiting") return { kind: "waiting", size: 17, fill: null, ring: COLOR.waiting, glow: "0 0 10px rgba(255, 181, 71, 0.7)", mark: null, flicker: true };
  if (v === "possessed") return { kind: "possessed", size: 18, fill: COLOR.possessed, ring: null, glow: "0 0 12px #FF5A6A", mark: "×", flicker: false };
  if (v === "dead") return { kind: "dead", size: 10, fill: COLOR.dead, ring: null, glow: null, mark: null, flicker: false };
  return EMPTY;
}

/** The words for a line's status, as the status chip shows them: Open, Pending approval, Dead, Possessed, Closed. */
export const statusWord = (status: LineView["status"]): string => lineChip(status).label;

/** "Ana to FinOps, open, 4 of 4 bits left. Show the line." / "Patch Ben to SecOps". */
export function cellLabel(c: BayCell): string {
  const l = c.line;
  if (!l) return `Patch ${c.fromName} to ${c.toName}`;
  const word = statusWord(l.status).toLowerCase();
  const bits = l.status === "OPEN" || l.status === "DEAD" || l.status === "POSSESSED" ? `, ${trimBits(l.bitsLeft)} of ${trimBits(l.budgetBits)} bits left` : "";
  return `${c.fromName} to ${c.toName}, ${word}${bits}. Show the line.`;
}

/** "21.67 of 24 bits left · each reply spends 2.32". */
export const bitsLine = (l: Pick<LineView, "bitsLeft" | "budgetBits" | "allowedAnswers">): string => `${trimBits(l.bitsLeft)} of ${trimBits(l.budgetBits)} bits left · each reply spends ${costBits(l.allowedAnswers.length).toFixed(2)}`;

// ---------------------------------------------------------------------------------------------------- selection

export interface SelectionInput {
  requests: readonly LineView[];
  owns: readonly string[];
  approvals: readonly Approval[];
}

/** Where the viewer is wanted: the first request they may decide, else the first familiar approval. */
export function waitingFor({ requests, owns, approvals }: SelectionInput): string | undefined {
  const r = decidable(requests, owns)[0];
  if (r) return cellKey(r.from, r.to);
  const a = approvals[0];
  return a ? cellKey(a.from, a.to) : undefined;
}

/**
 * The cell to select first: the first request waiting for the viewer, else the first familiar approval, else the most
 * recently active line (calls, then approval time), else the first cell of the grid.
 */
export function defaultSelection(bay: Bay, input: SelectionInput & { activity?: ReadonlyMap<string, number> }): string | undefined {
  const all = bay.cells.flat().filter((c): c is BayCell => c !== null);
  const waiting = waitingFor(input);
  if (waiting && all.some((c) => c.key === waiting)) return waiting;
  const activity = input.activity ?? new Map();
  const withLine = all.filter((c) => c.line && c.line.status !== "CLOSED");
  const pool = withLine.length ? withLine : all.filter((c) => c.line);
  const best = [...pool].sort((a, b) => at(b.line as LineView, activity) - at(a.line as LineView, activity) || (a.key < b.key ? -1 : 1))[0];
  return best?.key ?? all[0]?.key;
}

/** The agent a pair key points at. */
export const agentOfKey = (key: string | undefined): string | undefined => key?.split("|")[1];

/**
 * The line a click on an agent's nameplate selects: a request waiting for the viewer, else a familiar approval, else the
 * agent's most recently active line, else nothing.
 */
export function bestCellOf(agent: string, input: SelectionInput & { lines: readonly LineView[]; activity?: ReadonlyMap<string, number> }): string | undefined {
  const r = decidable(input.requests, input.owns).find((x) => x.to === agent);
  if (r) return cellKey(r.from, r.to);
  const a = input.approvals.find((x) => x.to === agent);
  if (a) return cellKey(a.from, a.to);
  const activity = input.activity ?? new Map();
  const mine = input.lines.filter((l) => l.to === agent);
  const pool = mine.filter((l) => l.status !== "CLOSED");
  const best = [...(pool.length ? pool : mine)].sort((x, y) => at(y, activity) - at(x, activity) || (x.id < y.id ? -1 : 1))[0];
  return best ? cellKey(best.from, best.to) : undefined;
}

const ORDER: Record<LineView["status"], number> = { REQUESTED: 0, POSSESSED: 1, OPEN: 2, DEAD: 3, CLOSED: 4 };

/** The whitelist of one agent: the pair's line for every caller that has one, waiting first, then possessed, open, dead, closed, then by name. */
export function whitelistOf(agent: string, lines: readonly LineView[], nameFor: (id: string) => string, activity: ReadonlyMap<string, number> = new Map()): LineView[] {
  const callers = [...new Set(lines.filter((l) => l.to === agent).map((l) => l.from))];
  const picked = callers.map((c) => lineOfPair(lines.filter((l) => l.from === c && l.to === agent), activity)).filter((l): l is LineView => !!l);
  return picked.sort((a, b) => ORDER[a.status] - ORDER[b.status] || nameFor(a.from).localeCompare(nameFor(b.from)));
}

// ---------------------------------------------------------------------------------------------------- side panel

export type PanelMode = { mode: "request"; line: LineView } | { mode: "approval"; approvals: Approval[]; line?: LineView } | { mode: "line"; line: LineView } | { mode: "empty" };

/** What the side panel shows for a cell: a request the viewer may decide, a familiar approval waiting for them, the line, or an empty jack. */
export function panelModeOf(cell: BayCell, { requests, owns, approvals }: SelectionInput): PanelMode {
  const request = decidable(requests, owns).find((r) => r.from === cell.from && r.to === cell.to);
  if (request) return { mode: "request", line: request };
  const here = approvals.filter((a) => a.from === cell.from && a.to === cell.to);
  if (here.length) return { mode: "approval", approvals: here, ...(cell.line ? { line: cell.line } : {}) };
  return cell.line ? { mode: "line", line: cell.line } : { mode: "empty" };
}

// ---------------------------------------------------------------------------------------------------- filters and search

export type Filter = "all" | "live" | "waiting" | "possessed";
export const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "waiting", label: "Waiting" },
  { key: "possessed", label: "Possessed" },
];

/** Whether a cell is lit under a filter. Everything matches All; an empty cell never matches the others. */
export function matchesFilter(filter: Filter, line: Pick<LineView, "status"> | undefined): boolean {
  if (filter === "all") return true;
  const v = line ? visualOf(line.status) : null;
  return (filter === "live" && v === "live") || (filter === "waiting" && v === "waiting") || (filter === "possessed" && v === "possessed");
}

const norm = (s: string): string => s.trim().toLowerCase().replace(/^@/, "");
/** "Ring for…": a case-insensitive substring match on a jack's name, id or tags. */
export function matchesSearch(query: string, jack: Pick<Jack, "id" | "name" | "tags"> | undefined, fallbackName = ""): boolean {
  const q = norm(query);
  if (!q) return true;
  const hay = jack ? [jack.name, jack.id, ...jack.tags] : [fallbackName];
  return hay.some((t) => norm(t).includes(q));
}

/**
 * The bay under a search. Columns and rows that match are kept. When only one side matches anything, the other side is
 * left whole (typing a team's name keeps every caller); when neither side matches, nothing is left.
 */
export function searchBay(bay: Bay, query: string): Bay {
  if (!query.trim()) return bay;
  const colHit = bay.columns.map((c) => matchesSearch(query, c.jack));
  const rowHit = bay.rows.map((r) => matchesSearch(query, r.jack, r.name));
  const anyCol = colHit.some(Boolean);
  const anyRow = rowHit.some(Boolean);
  /** Indices a side keeps: its own hits, or everything when it has none but the other side has. */
  const idx = (hit: boolean[], other: boolean, n: number): number[] =>
    Array.from({ length: n }, (_, i) => i).filter((i) => (hit.some(Boolean) ? hit[i] : other));
  const colIdx = idx(colHit, anyRow, bay.columns.length);
  const rowIdx = idx(rowHit, anyCol, bay.rows.length);
  let groups: Bay["groups"] = null;
  if (bay.groups) {
    const names = bay.groups.flatMap((g) => Array.from({ length: g.span }, () => g.name));
    const kept = colIdx.map((i) => names[i]!);
    groups = [...new Set(kept)].map((name) => ({ name, span: kept.filter((n) => n === name).length }));
  }
  return { columns: colIdx.map((i) => bay.columns[i]!), groups, rows: rowIdx.map((i) => bay.rows[i]!), cells: rowIdx.map((r) => colIdx.map((c) => bay.cells[r]![c] ?? null)), crowded: bay.crowded };
}

// ---------------------------------------------------------------------------------------------------- roving focus

export interface Pos {
  r: number;
  c: number;
}

/** Where an arrow key (or Home or End) moves from `pos`, skipping holes (a caller meeting itself). Stays put at an edge. */
export function moveFocus(pos: Pos, key: string, cells: readonly (unknown | null)[][]): Pos {
  const rows = cells.length;
  const cols = cells[0]?.length ?? 0;
  if (key === "Home" || key === "End") {
    const order = Array.from({ length: cols }, (_, i) => (key === "Home" ? i : cols - 1 - i));
    const c = order.find((i) => cells[pos.r]?.[i] != null);
    return c === undefined ? pos : { r: pos.r, c };
  }
  const dr = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  const dc = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
  if (dr === 0 && dc === 0) return pos;
  let r = pos.r + dr;
  let c = pos.c + dc;
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    if (cells[r]![c] != null) return { r, c };
    r += dr;
    c += dc;
  }
  return pos;
}

/** The first cell that is not a hole, for the roving tab stop. */
export function firstPos(cells: readonly (unknown | null)[][]): Pos | undefined {
  for (let r = 0; r < cells.length; r++) for (let c = 0; c < (cells[r]?.length ?? 0); c++) if (cells[r]![c] != null) return { r, c };
  return undefined;
}
