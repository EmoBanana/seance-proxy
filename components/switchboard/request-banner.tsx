import { bannerText } from "@/lib/requests";
import type { Approval, Jack, LineView } from "@/lib/types";

/** Only when the viewer has something to decide: a link down to the requests card. */
export function RequestBanner({ requests, approvals, jacks }: { requests: readonly LineView[]; approvals: readonly Approval[]; jacks: readonly Jack[] | undefined }) {
  const text = bannerText(requests, approvals, jacks);
  if (!text) return null;
  return (
    <a href="#requests" data-testid="request-banner" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[14px] border border-[#8A5A1A] bg-[#221405] px-[18px] py-3.5 text-parchment no-underline shadow-[0_0_30px_rgba(255,181,71,.12)] hover:text-parchment">
      <span aria-hidden="true" className="sp-flicker h-3 w-3 shrink-0 rounded-full bg-amber shadow-[0_0_14px_#FFB547]" />
      <span className="min-w-[260px] flex-1 text-[15px] leading-normal">
        <strong className="font-bold text-amber">Someone is on the line.</strong> {text}
      </span>
      <span className="inline-flex min-h-11 items-center rounded-full border border-amber px-4 text-sm font-bold text-amber">Review the request</span>
    </a>
  );
}
