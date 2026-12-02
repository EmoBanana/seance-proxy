import { Flag, Globe, Hash } from "lucide-react";
import { Arrow, Arrowed } from "@/components/arrowed";
import { AnswerChip } from "@/components/answer-chip";
import { DecisionChip } from "@/components/decision-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { REASON_HELP, isComputed, isRefusal, isSealed, isZeroBit } from "@/lib/decisions";
import { clock, nameOf } from "@/lib/format";
import type { CallResult, Jack } from "@/lib/types";
import { ComputedLock } from "./computed-lock";
import { RefusalRoutes } from "./refusal-routes";
import { SealedReply } from "./sealed-reply";

const SHOWS_BITS = new Set(["DELIVERED", "DUPLICATE", "REPEAT", "ALREADY_KNOWN"]);

function answeredBy(r: CallResult, jacks: readonly Jack[] | undefined): string | undefined {
  if (!r.agent) return undefined;
  if (r.agent === "code") return undefined; // shown as the lock
  if (r.agent === "rules") return "rules";
  if (r.agent.startsWith("familiar:")) return `${nameOf(jacks, r.agent.slice("familiar:".length))}'s familiar`;
  return r.agent;
}

export interface CallCardProps {
  result: CallResult;
  jacks: readonly Jack[] | undefined;
  /** True when the viewer owns the target and the answer is waiting for approval. */
  canDecide?: boolean;
  onDecide?(id: string, approve: boolean): void;
}

export function CallCard({ result: r, jacks, canDecide, onDecide }: CallCardProps) {
  const sealed = isSealed(r);
  const from = nameOf(jacks, r.from);
  const SourceIcon = r.source === "slack" ? Hash : Globe;
  return (
    <Card data-testid="call-card" data-id={r.id} data-decision={r.decision} data-status={r.status} {...(!sealed && r.value !== undefined ? { "data-value": r.value } : {})} className="space-y-2 p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <SourceIcon aria-label={r.source === "slack" ? "Slack" : "Web"} role="img" className="h-3.5 w-3.5" />
        <span className="font-medium text-ink">
          {from}<Arrow />{r.to}
        </span>
        <time className="ml-auto" dateTime={new Date(r.createdAt).toISOString()}>
          {clock(r.createdAt)}
        </time>
      </div>
      <p className="line-clamp-2 text-sm text-ink" data-testid="call-question">
        {r.text}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <DecisionChip result={r} />
        {sealed ? null : (
          <>
            {r.value !== undefined && <AnswerChip value={r.value} />}
            {SHOWS_BITS.has(r.decision) && (
              <span className="text-xs text-muted" data-testid="call-bits">
                {isZeroBit(r) ? "0 bits" : `${r.bits} bits`}
              </span>
            )}
            {isComputed(r) ? <ComputedLock /> : answeredBy(r, jacks) && r.value !== undefined ? <span className="text-xs text-muted">answered by {answeredBy(r, jacks)}</span> : null}
            {r.juror?.verdict === "SUSPICIOUS" && (
              <Badge tone="amber" title={r.juror.reason} data-testid="juror-flag">
                <Flag aria-hidden className="h-3 w-3" />
                Juror: suspicious
              </Badge>
            )}
          </>
        )}
      </div>
      {sealed && <SealedReply />}
      {!sealed && r.reasons && r.reasons.length > 0 && (
        <ul className="space-y-1" aria-label="Reasons">
          {r.reasons.map((x) => (
            <li key={x} className="flex items-center gap-2 text-sm text-muted">
              <Badge tone="red" data-reason={x}>
                {x}
              </Badge>
              {REASON_HELP[x]}
            </li>
          ))}
        </ul>
      )}
      {!sealed && isRefusal(r) && <RefusalRoutes routes={r.routes} answerable={r.decision === "NOT_ANSWERABLE" ? r.answerable : undefined} />}
      {canDecide && r.decision === "PENDING_APPROVAL" && (
        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="primary" onClick={() => onDecide?.(r.id, true)}>
            Approve
          </Button>
          <Button size="sm" variant="danger" onClick={() => onDecide?.(r.id, false)}>
            Decline
          </Button>
        </div>
      )}
    </Card>
  );
}
