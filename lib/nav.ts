import type { StateView } from "./types";

export interface NavBadges {
  /** Requests the viewer may decide, plus familiar approvals waiting for them. */
  waiting: number;
  /** Possessed lines the viewer can see. */
  possessed: number;
}

export function navBadges(state: Pick<StateView, "requests" | "approvals" | "owns" | "lines"> | undefined): NavBadges {
  if (!state) return { waiting: 0, possessed: 0 };
  const waiting = state.requests.filter((r) => r.status === "REQUESTED" && state.owns.includes(r.to)).length + state.approvals.length;
  const possessed = state.lines.filter((l) => l.status === "POSSESSED").length;
  return { waiting, possessed };
}
