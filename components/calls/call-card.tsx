import { Bot, Flag, Globe, Hash, type LucideIcon } from "lucide-react";
import { Arrow } from "@/components/arrowed";
import { AnswerChip } from "@/components/answer-chip";
import { DecisionChip } from "@/components/decision-chip";
import { ReasonBadge } from "@/components/reason-badge";
import { Button } from "@/components/ui/button";
import { REASON_HELP, isComputed, isRefusal, isSealed, isZeroBit } from "@/lib/decisions";
import { clock, nameOf, trimBits } from "@/lib/format";
import type { CallResult, CallSource, Jack } from "@/lib/types";
import { ComputedLock } from "./computed-lock";
import { RefusalRoutes } from "./refusal-routes";
import { SealedReply } from "./sealed-reply";

const SHOWS_BITS = new Set(["DELIVERED", "DUPLICATE", "REPEAT", "ALREADY_KNOWN"]);

/** "2.32 bits spent · 21.67 left", "0 bits · repeat". */
export function receipt(r: CallResult): string {
  if (r.decision === "REPEAT" || r.decision === "DUPLICATE") return "0 bits · repeat";
  if (r.decision === "ALREADY_KNOWN") return "0 bits · already known";
  if (isZeroBit(r)) return "0 bits";
  return `${r.bits} bits spent${r.bitsLeft !== undefined ? ` · ${trimBits(r.bitsLeft)} left` : ""}`;
}

/** The tag, icon and icon name for where a call came from. The tag is set in small caps, so "via MCP" reads VIA MCP. */
export const SOURCES: Record<CallSource, { tag: string; icon: LucideIcon; name: string }> = {
  slack: { tag: "via Slack", icon: Hash, name: "Slack" },
  web: { tag: "via the web", icon: Globe, name: "Web" },
  mcp: { tag: "via MCP", icon: Bot, name: "MCP" },
};

export interface CallCardProps {
  result: CallResult;
  jacks: readonly Jack[] | undefined;
  /** True when the viewer owns the target and the answer is waiting for approval. */
  canDecide?: boolean;
  onDecide?(id: string, approve: boolean): void;
}

/** A telegram slip: parchment with scorched edges, the question typed on it and the decision stamped. */
export function CallCard({ result: r, jacks, canDecide, onDecide }: CallCardProps) {
  const sealed = isSealed(r);
  const from = nameOf(jacks, r.from);
  const via = SOURCES[r.source] ?? SOURCES.web;
  const SourceIcon = via.icon;
  const time = clock(r.createdAt).slice(0, 5);
  return (
    <article data-testid="call-card" data-id={r.id} data-decision={r.decision} data-status={r.status} {...(!sealed && r.value !== undefined ? { "data-value": r.value } : {})} className="slip flex flex-col gap-2.5 rounded-[4px] px-[18px] py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-dashed border-faint pb-2">
        <span className="flex items-center gap-2 font-engraved text-[13px] font-bold tracking-[0.18em] text-ink-brown">
          <SourceIcon aria-label={via.name} role="img" className="h-3.5 w-3.5" />
          Telegram ·{" "}
          <time dateTime={new Date(r.createdAt).toISOString()}>{time}</time>
          <span data-testid="source-tag" className="rounded-[3px] border border-ink-brown px-1.5 py-px text-[11px] font-bold tracking-[0.06em] text-ink-brown">
            {via.tag}
          </span>
        </span>
        <span className="font-engraved text-sm font-bold tracking-[0.08em] text-ink">
          {from}
          <Arrow />
          {r.to}
        </span>
      </div>
      <p className="m-0 line-clamp-2 font-typewriter text-[15px] leading-normal before:content-['“'] after:content-['”']" data-testid="call-question">
        {r.text}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <DecisionChip result={r} />
        {sealed ? null : (
          <>
            {r.value !== undefined && <AnswerChip value={r.value} />}
            {SHOWS_BITS.has(r.decision) && (
              <span className="text-[13px] font-semibold text-[#3B2716]" data-testid="call-bits">
                {receipt(r)}
              </span>
            )}
            {isComputed(r) && <ComputedLock />}
            {r.juror?.verdict === "SUSPICIOUS" && (
              <span title={r.juror.reason} data-testid="juror-flag" className="inline-flex items-center gap-1 rounded border border-ink-amber px-2 py-0.5 text-xs font-bold text-ink-amber">
                <Flag aria-hidden className="h-3 w-3" />
                Juror: suspicious
              </span>
            )}
          </>
        )}
      </div>
      {sealed && <SealedReply />}
      {!sealed && r.reasons && r.reasons.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Reasons">
          {r.reasons.map((x) => (
            <li key={x} className="flex items-center gap-2 text-[13px] text-[#3B2716]">
              <ReasonBadge code={x} paper />
              {REASON_HELP[x]}
            </li>
          ))}
        </ul>
      )}
      {!sealed && isRefusal(r) && <RefusalRoutes routes={r.routes} answerable={r.decision === "NOT_ANSWERABLE" ? r.answerable : undefined} />}
      {canDecide && r.decision === "PENDING_APPROVAL" && (
        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="approve" className="bg-ink-green text-parchment shadow-none hover:bg-ink-green hover:text-parchment" onClick={() => onDecide?.(r.id, true)}>
            Approve
          </Button>
          <Button size="sm" variant="paper" onClick={() => onDecide?.(r.id, false)}>
            Decline
          </Button>
        </div>
      )}
    </article>
  );
}
