// The cord board's geometry and rules, as plain functions, plus what the whole app shares about a line's status.
// One coordinate system: 0 0 1100 460.
import type { Approval, Jack, LineView } from "./types";

export const W = 1100;
export const H = 460;
export const ROW_Y = { agentName: 62, agentSocket: 128, callerSocket: 330, callerName: 392 } as const;
export const MAX_CALLERS = 5;
export const MAX_PER_PANEL = 6;

/** x of slot k out of n evenly spaced slots between 100 and 1000. One slot sits in the middle. */
export const slotX = (k: number, slots: number): number => (slots <= 1 ? 550 : 100 + (k * 900) / (slots - 1));

/** What a cord looks like: a line's status as the board sees it. Closed lines are not drawn. */
export type Visual = "live" | "waiting" | "possessed" | "dead";
export const visualOf = (status: LineView["status"]): Visual | null =>
  status === "OPEN" ? "live" : status === "REQUESTED" ? "waiting" : status === "POSSESSED" ? "possessed" : status === "DEAD" ? "dead" : null;
export const isDrawn = (l: Pick<LineView, "status">): boolean => visualOf(l.status) !== null;

export const COLOR: Record<Visual, string> = { live: "#8BFFCB", waiting: "#FFB547", possessed: "#FF5A6A", dead: "#6B6F7A" };
export const WORD: Record<Visual, string> = { live: "live", waiting: "waiting for its owner", possessed: "possessed", dead: "dead" };
const SEVERITY: Record<Visual, number> = { possessed: 3, waiting: 2, dead: 1, live: 0 };

/** The worst status of a set: possessed, then waiting, then (for a lamp) live. Dead lines do not light a lamp. */
export function worstOf(vs: readonly Visual[]): "live" | "waiting" | "possessed" {
  const w = vs.reduce<number>((m, v) => Math.max(m, v === "dead" ? 0 : SEVERITY[v]), 0);
  return w >= 3 ? "possessed" : w >= 2 ? "waiting" : "live";
}

export const isAgent = (j: Pick<Jack, "answeredBy">): boolean => j.answeredBy === "vault" || j.answeredBy === "familiar";

// ---------------------------------------------------------------------------------------------------- panels

export interface Panel {
  key: string;
  name: string;
  agents: Jack[];
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export const roman = (n: number): string => ROMAN[n - 1] ?? String(n);
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Six agents or fewer: one board, no tabs. More: group by the jack's `panel`, else by kind ("Team vaults", "Familiars"),
 * and split a group of more than six into "Name I", "Name II".
 */
export function panelsOf(agents: readonly Jack[]): { panels: Panel[]; tabs: boolean } {
  if (agents.length <= MAX_PER_PANEL) return { panels: [{ key: "board", name: "Board No. 1", agents: [...agents] }], tabs: false };
  const groups = new Map<string, Jack[]>();
  for (const a of agents) {
    const name = a.panel?.trim() || (a.answeredBy === "familiar" ? "Familiars" : "Team vaults");
    groups.set(name, [...(groups.get(name) ?? []), a]);
  }
  const panels: Panel[] = [];
  for (const [name, list] of groups) {
    if (list.length <= MAX_PER_PANEL) {
      panels.push({ key: slug(name), name, agents: list });
      continue;
    }
    for (let i = 0; i * MAX_PER_PANEL < list.length; i++) {
      const n = `${name} ${roman(i + 1)}`;
      panels.push({ key: slug(n), name: n, agents: list.slice(i * MAX_PER_PANEL, (i + 1) * MAX_PER_PANEL) });
    }
  }
  return { panels, tabs: true };
}

export const panelOfAgent = (panels: readonly Panel[], agentId: string): Panel | undefined => panels.find((p) => p.agents.some((a) => a.id === agentId));

/** A lamp for a jack: possessed when any of its lines is, waiting when a request or approval waits for it, else live. */
export function lampOf(agentId: string, lines: readonly LineView[], approvals: readonly Approval[] = []): "live" | "waiting" | "possessed" {
  const vs = lines.filter((l) => l.to === agentId).map((l) => visualOf(l.status)).filter((v): v is Visual => v !== null);
  const w = worstOf(vs);
  if (w !== "live") return w;
  return approvals.some((a) => a.to === agentId) ? "waiting" : "live";
}

// ---------------------------------------------------------------------------------------------------- layout

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface CordPlan {
  line: LineView;
  visual: Visual;
  fx: number;
  tx: number;
  d: string;
}
export interface Trunk {
  to: string;
  fx: number;
  tx: number;
  count: number;
  d: string;
}
export interface Layout {
  agentX: Map<string, number>;
  spareAgentX: number;
  callers: { jack: string; x: number; lines: LineView[] }[];
  overflow: { x: number; jacks: string[] } | undefined;
  whitelistX: number;
  cords: CordPlan[];
  trunks: Trunk[];
  obstacles: Box[];
}

export const cordPath = (fx: number, tx: number): string => `M ${fx} ${ROW_Y.callerSocket} C ${fx} 229, ${tx} 229, ${tx} ${ROW_Y.agentSocket}`;

/** Callers: the jacks that call on the lines, most recently active first (`activity` is a time per line id). */
export function orderCallers(lines: readonly LineView[], activity: ReadonlyMap<string, number> = new Map()): string[] {
  const score = new Map<string, number>();
  const first = new Map<string, number>();
  lines.forEach((l, i) => {
    if (!first.has(l.from)) first.set(l.from, i);
    score.set(l.from, Math.max(score.get(l.from) ?? 0, activity.get(l.id) ?? l.approvedAt ?? 0));
  });
  return [...first.keys()].sort((a, b) => (score.get(b)! - score.get(a)!) || first.get(a)! - first.get(b)!);
}

/**
 * Callers left to right in barycentre order: by the mean slot x of the agents they ring, which keeps cords from crossing
 * more than they must. Ties go to the caller with the latest activity.
 */
export function barycentreOrder(callers: readonly string[], lines: readonly LineView[], agentX: ReadonlyMap<string, number>, activity: ReadonlyMap<string, number> = new Map()): string[] {
  const mean = (c: string): number => {
    const xs = lines.filter((l) => l.from === c && agentX.has(l.to)).map((l) => agentX.get(l.to)!);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 550;
  };
  const latest = (c: string): number => Math.max(0, ...lines.filter((l) => l.from === c).map((l) => activity.get(l.id) ?? l.approvedAt ?? 0));
  return [...callers].sort((a, b) => mean(a) - mean(b) || latest(b) - latest(a));
}

export const NAMEPLATE = { w: 150, h: 46 };
export const SOCKET = 46;
export const TAG = { w: 120, h: 34 };

/** Rendered sizes in CSS pixels (spec 9): nameplate 118 x 36, socket 36 x 36, tag 112 x 26. */
export const PX = { nameplate: { w: 118, h: 36 }, socket: { w: 36, h: 36 }, tag: { w: 112, h: 26 } } as const;

export interface BoxSizes {
  nameplate: { w: number; h: number };
  socket: { w: number; h: number };
  tag: { w: number; h: number };
}

/** The pixel boxes in viewBox units for a face that renders `faceWidth` px wide: u = 1100 / faceWidth. Falls back to the old fixed boxes without a width. */
export function boxSizes(faceWidth: number | undefined): BoxSizes {
  if (!faceWidth || !Number.isFinite(faceWidth) || faceWidth <= 0) return { nameplate: NAMEPLATE, socket: { w: SOCKET, h: SOCKET }, tag: TAG };
  const u = W / faceWidth;
  const k = (b: { w: number; h: number }) => ({ w: b.w * u, h: b.h * u });
  return { nameplate: k(PX.nameplate), socket: k(PX.socket), tag: k(PX.tag) };
}

export function layoutBoard(agents: readonly Jack[], lines: readonly LineView[], activity: ReadonlyMap<string, number> = new Map(), sizes: BoxSizes = boxSizes(undefined)): Layout {
  const ids = new Set(agents.map((a) => a.id));
  const panelLines = lines.filter((l) => isDrawn(l) && ids.has(l.to)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const aSlots = agents.length + 1;
  const agentX = new Map(agents.map((a, k) => [a.id, slotX(k, aSlots)]));
  const spareAgentX = slotX(agents.length, aSlots);

  // the five most recently active callers get slots (the rest fold into "+N more"), laid out in barycentre order
  const byActivity = orderCallers(panelLines, activity);
  const hidden = byActivity.slice(MAX_CALLERS);
  const shown = barycentreOrder(byActivity.slice(0, MAX_CALLERS), panelLines, agentX, activity);
  const cSlots = shown.length + (hidden.length ? 1 : 0) + 1;
  const callerX = new Map(shown.map((c, k) => [c, slotX(k, cSlots)]));
  const overflow = hidden.length ? { x: slotX(shown.length, cSlots), jacks: hidden } : undefined;
  const whitelistX = slotX(cSlots - 1, cSlots);

  const cords: CordPlan[] = [];
  const trunkCount = new Map<string, number>();
  for (const l of panelLines) {
    const fx = callerX.get(l.from);
    const tx = agentX.get(l.to)!;
    if (fx === undefined) {
      trunkCount.set(l.to, (trunkCount.get(l.to) ?? 0) + 1);
      continue;
    }
    cords.push({ line: l, visual: visualOf(l.status)!, fx, tx, d: cordPath(fx, tx) });
  }
  const trunks: Trunk[] = overflow ? [...trunkCount].map(([to, count]) => ({ to, count, fx: overflow.x, tx: agentX.get(to)!, d: cordPath(overflow.x, agentX.get(to)!) })) : [];

  const obstacles: Box[] = [];
  for (const x of [...agentX.values(), spareAgentX]) {
    obstacles.push({ x, y: ROW_Y.agentName, ...sizes.nameplate }, { x, y: ROW_Y.agentSocket, ...sizes.socket });
  }
  for (const x of [...callerX.values(), ...(overflow ? [overflow.x] : []), whitelistX]) {
    obstacles.push({ x, y: ROW_Y.callerSocket, ...sizes.socket }, { x, y: ROW_Y.callerName, ...sizes.nameplate });
  }
  const callers = shown.map((jack) => ({ jack, x: callerX.get(jack)!, lines: panelLines.filter((l) => l.from === jack) }));
  return { agentX, spareAgentX, callers, overflow, whitelistX, cords, trunks, obstacles };
}

// ---------------------------------------------------------------------------------------------------- tags

export const TAG_STEPS = [0.25, 0.35, 0.5, 0.65, 0.75] as const;

export function bezierPoint(fx: number, tx: number, t: number): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: fx * (u * u * u + 3 * u * u * t) + tx * (3 * u * t * t + t * t * t),
    y: ROW_Y.callerSocket * u * u * u + 229 * 3 * u * u * t + 229 * 3 * u * t * t + ROW_Y.agentSocket * t * t * t,
  };
}

export const overlaps = (a: Box, b: Box): boolean => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

export interface PlacedTag {
  id: string;
  x: number;
  y: number;
  t: number;
  /** -2 to +2 degrees. */
  rot: number;
}

const ROTATIONS = [-2, 2, -1, 1] as const;

/**
 * Each tag goes at the first t whose box (112 x 26 px in viewBox units, see `boxSizes`) overlaps no earlier tag, nameplate or socket. A tag that fits nowhere is
 * left out (the line stays reachable from the directory).
 */
export function placeTags(cords: readonly { id: string; fx: number; tx: number }[], obstacles: readonly Box[], tag: { w: number; h: number } = TAG): Map<string, PlacedTag> {
  const placed = new Map<string, PlacedTag>();
  const taken: Box[] = [];
  for (const c of cords) {
    for (const t of TAG_STEPS) {
      const p = bezierPoint(c.fx, c.tx, t);
      const box: Box = { x: p.x, y: p.y, ...tag };
      if (taken.some((b) => overlaps(box, b)) || obstacles.some((b) => overlaps(box, b))) continue;
      taken.push(box);
      placed.set(c.id, { id: c.id, x: p.x, y: p.y, t, rot: ROTATIONS[placed.size % ROTATIONS.length]! });
      break;
    }
  }
  return placed;
}

// ---------------------------------------------------------------------------------------------------- style and focus

export interface CordStyle {
  stroke: string;
  width: number;
  dash: string | undefined;
  filter: "ecto" | "possessed" | undefined;
  anim: "flow" | "flicker" | undefined;
  /** Opacity of the coloured cord and of its dark under-stroke. */
  opacity: number;
  shade: number;
  /** Opacity of the travelling spirit current (0 = not drawn). */
  current: number;
}

/** Cords of the focused agent are full colour with a glow; every other cord is dimmed, flat and quiet. */
export function cordStyle(visual: Visual, o: { selected: boolean; focused: boolean }): CordStyle {
  const dimmed = !o.focused;
  return {
    stroke: COLOR[visual],
    width: visual === "live" ? (o.selected ? 6 : 4) : o.selected ? 5 : 4,
    dash: visual === "waiting" ? "10 9" : undefined,
    filter: dimmed ? undefined : visual === "live" ? "ecto" : visual === "possessed" ? "possessed" : undefined,
    anim: dimmed ? undefined : visual === "waiting" ? "flow" : visual === "possessed" ? "flicker" : undefined,
    opacity: dimmed ? 0.35 : 1,
    shade: dimmed ? 0.25 : 0.55,
    current: visual === "live" ? (dimmed ? 0.3 : 0.95) : 0,
  };
}

/** Callers with no cord to the focused agent sit at 75%, like the other dimmed plates: at 55% their 10.5px sub-label fell to 3.2:1. */
export const CALLER_DIM = 0.75;
export const callerDim = (focus: string | null, callerLines: readonly Pick<LineView, "to">[]): number => (focus === null || callerLines.some((l) => l.to === focus) ? 1 : CALLER_DIM);

/** The agent with the most waiting or possessed lines, then the most lines, else the first one. */
export function hotAgent(agents: readonly Pick<Jack, "id">[], lines: readonly LineView[]): string | undefined {
  const score = (id: string) => {
    const mine = lines.filter((l) => l.to === id);
    return { hot: mine.filter((l) => l.status === "REQUESTED" || l.status === "POSSESSED").length };
  };
  const best = agents.map((a, i) => ({ id: a.id, i, ...score(a.id) })).sort((a, b) => b.hot - a.hot || a.i - b.i)[0];
  return best?.id;
}

// ---------------------------------------------------------------------------------------------------- patch card

export const costBits = (answers: number): number => Math.log2(Math.max(2, answers));

/** "Each reply spends log₂ 5 = 2.32 bits, so 9 more replies before it hangs up." */
export function costNote(line: Pick<LineView, "status" | "allowedAnswers" | "bitsLeftMillibits">): string {
  if (line.status === "POSSESSED") return "Quarantined. Nothing travels on this line until an owner releases it from the crypt.";
  const n = line.allowedAnswers.length;
  const cost = costBits(n);
  const more = Math.floor(line.bitsLeftMillibits / 1000 / cost + 1e-9);
  if (line.status === "REQUESTED") return `Each reply will spend log₂ ${n} = ${cost.toFixed(2)} bits, so ${more} ${more === 1 ? "reply" : "replies"} once the line opens.`;
  return `Each reply spends log₂ ${n} = ${cost.toFixed(2)} bits, so ${more} more ${more === 1 ? "reply" : "replies"} before it hangs up.`;
}
