// What the patch bay (and the rest of the app) shares about a line's status. The cord board's geometry is gone.
import type { Jack, LineView } from "./types";

/** What a line looks like: its status as the patch bay sees it. Closed lines have no look of their own. */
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

/** Bits one reply spends: log₂ of the number of allowed answers (at least two). */
export const costBits = (answers: number): number => Math.log2(Math.max(2, answers));
