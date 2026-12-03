import type { Jack, LineView, Approval } from "@/lib/types";
import { decidable, requestTitle } from "@/lib/requests";
import { nameOf } from "@/lib/format";

/** How many things wait for the viewer, and the first of them in words. Null when nothing waits. */
export function attentionOf(requests: readonly LineView[], owns: readonly string[], approvals: readonly Approval[], jacks: readonly Jack[]): { count: number; first: string } | null {
  const mine = decidable(requests, owns);
  const count = mine.length + approvals.length;
  if (count === 0) return null;
  const first = mine[0] ? requestTitle(mine[0], jacks) : `${nameOf(jacks, approvals[0]!.from)} asks your familiar`;
  return { count, first };
}

/** The amber pill above the bay. Clicking it selects the first waiting cell. */
export function Attention({ count, first, onPick }: { count: number; first: string; onPick(): void }) {
  return (
    <button type="button" onClick={onPick} className="inline-flex min-h-11 items-center gap-2.5 self-start rounded-full border border-[#8A5A1A] bg-[#221405] px-[18px] text-sm text-parchment hover:border-amber">
      <span aria-hidden="true" className="sp-flicker h-2.5 w-2.5 rounded-full bg-amber shadow-[0_0_12px_#FFB547]" />
      <strong className="font-bold text-amber">{count} waiting for you</strong>
      <span>{first}</span>
    </button>
  );
}
