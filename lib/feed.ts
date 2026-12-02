import type { CallResult } from "./types";

/** Calls the viewer may see, plus the results this browser's composer got back. By id; the newer `updatedAt` wins; newest first. */
export function mergeResults(polled: readonly CallResult[], local: readonly CallResult[]): CallResult[] {
  const byId = new Map<string, CallResult>();
  for (const r of [...polled, ...local]) {
    const cur = byId.get(r.id);
    if (!cur || r.updatedAt >= cur.updatedAt) byId.set(r.id, r);
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}
