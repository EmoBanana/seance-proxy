"use client";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { RevealedBar } from "@/components/revealed-bar";
import { Button } from "@/components/ui/button";
import { clock, nameOf, range, rm } from "@/lib/format";
import type { Jack, SecretView } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface SecretCardProps {
  secret: SecretView;
  jacks: readonly Jack[] | undefined;
  /** "Ben → FinOps" for a line ID, when known. */
  lineName(id: string): string | undefined;
  canReseal: boolean;
  onReseal(key: string): Promise<void>;
  /** 1 for "Box 01 · FinOps". */
  box?: number;
}

/** A safe-deposit box: walnut with a brass keyhole that glows once anyone has narrowed the figure. */
export function SecretCard({ secret, jacks, lineName, canReseal, onReseal, box = 1 }: SecretCardProps) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const narrowed = secret.narrowedBy.length > 0;
  const reseal = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onReseal(secret.key);
      setConfirm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <article data-testid="secret-card" data-key={secret.key} aria-labelledby={`s-${secret.key}`} className="walnut flex min-w-0 flex-col gap-4 rounded-2xl p-[22px] shadow-[inset_0_1px_0_rgba(244,213,141,.12),0_20px_40px_rgba(0,0,0,.45)]">
      <div className="flex items-center gap-3.5">
        <span aria-hidden="true" data-testid="keyhole" data-lit={narrowed} className={cn("grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[10px] border border-[#8A6A35] bg-card shadow-[inset_0_0_0_3px_#2A1A11,inset_0_0_0_4px_#6B4A2B]", narrowed && "sp-stir shadow-[inset_0_0_0_3px_#2A1A11,inset_0_0_0_4px_#6B4A2B,0_0_26px_rgba(139,255,203,.5)]")}>
          <KeyRound className={cn("h-6 w-6", narrowed ? "text-ecto" : "text-brass-light")} />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-engraved text-[13px] font-bold tracking-[0.18em] text-brass">
            Box {String(box).padStart(2, "0")} · {nameOf(jacks, secret.owner)}
          </span>
          <h3 id={`s-${secret.key}`} className="m-0 text-lg font-bold text-parchment">
            {secret.label}
          </h3>
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold text-body">What callers could have worked out</span>
        <RevealedBar secret={secret} />
      </div>

      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-3">
        <div className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Known window</dt>
          <dd className="m-0 font-typewriter text-[15px] text-ecto">{range(secret.anyoneCouldKnow.lo, secret.anyoneCouldKnow.hi)}</dd>
        </div>
        <div className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Floor</dt>
          <dd className="m-0 font-typewriter text-[15px] text-gilt">never tighter than {rm(secret.floor)}</dd>
        </div>
        <div className="flex basis-full flex-col gap-1">
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Who narrowed it</dt>
          <dd className="m-0" aria-label={`Who narrowed ${secret.label}`}>
            {secret.narrowedBy.length === 0 ? (
              <p className="m-0 text-sm text-body">Nobody yet. Nothing has been revealed.</p>
            ) : (
              <ul className="m-0 list-none space-y-1 p-0 text-sm leading-normal text-parchment">
                {secret.narrowedBy.map((n, i) => (
                  <li key={`${n.at}-${i}`} data-testid="narrowed-by">
                    {nameOf(jacks, n.from)}
                    {n.lineId && lineName(n.lineId) ? <> on <Arrowed text={lineName(n.lineId) as string} /></> : ""} · {n.bits} bits · <time dateTime={new Date(n.at).toISOString()}>{clock(n.at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>

      {canReseal && (
        <div className="flex flex-col gap-2">
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-11 items-center gap-2.5 self-start rounded-full bg-ink-red py-0 pl-1.5 pr-4 text-sm font-bold text-[#FFE9EA] shadow-[inset_0_-2px_0_rgba(0,0,0,.3),0_6px_14px_rgba(163,32,26,.35)] hover:bg-[#b8261f]">
              <span aria-hidden="true" className="grid h-[34px] w-[34px] place-items-center rounded-full bg-[#7E1712] font-display text-[15px] shadow-[inset_0_0_0_2px_#C1352D]">
                S
              </span>
              Reseal
            </button>
          ) : (
            <div role="alertdialog" aria-label={`Reseal ${secret.label}`} className="space-y-2 rounded-lg border border-amber/60 bg-amber-soft p-3 text-sm">
              <p className="m-0 text-parchment">Reseal forgets what anyone could know about this secret, for example at the start of a new quarter. Anyone could then ask again.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" size="sm" disabled={busy} onClick={reseal}>
                  Yes, reseal
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 text-sm text-possessed-text">
              {error}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
