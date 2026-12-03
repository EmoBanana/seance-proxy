"use client";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { RevealedBar } from "@/components/revealed-bar";
import { Button } from "@/components/ui/button";
import { clock, nameOf } from "@/lib/format";
import type { Jack, SecretView } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface SecretCardProps {
  secret: SecretView;
  jacks: readonly Jack[] | undefined;
  canReseal: boolean;
  onReseal(key: string): Promise<void>;
  /** 1 for "Box 01 · FinOps". */
  box?: number;
}

/** A safe-deposit box: walnut with a brass keyhole that glows once anyone has narrowed the figure. */
export function SecretCard({ secret, jacks, canReseal, onReseal, box = 1 }: SecretCardProps) {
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
    <article data-testid="secret-card" data-key={secret.key} aria-labelledby={`s-${secret.key}`} className="walnut flex min-w-0 flex-col gap-2.5 rounded-2xl px-4 py-3.5 shadow-[inset_0_1px_0_rgba(244,213,141,.12),0_20px_40px_rgba(0,0,0,.45)]">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" data-testid="keyhole" data-lit={narrowed} className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-[#8A6A35] bg-card shadow-[inset_0_0_0_3px_#2A1A11,inset_0_0_0_4px_#6B4A2B]", narrowed && "shadow-[inset_0_0_0_3px_#2A1A11,inset_0_0_0_4px_#6B4A2B,0_0_26px_rgba(139,255,203,.5)]")}>
          <KeyRound className={cn("h-5 w-5", narrowed ? "text-ecto" : "text-brass-light")} />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-engraved text-xs font-bold tracking-[0.18em] text-brass">
            Box {String(box).padStart(2, "0")} · {nameOf(jacks, secret.owner)}
          </span>
          <h3 id={`s-${secret.key}`} className="m-0 text-base font-bold text-parchment">
            {secret.label}
          </h3>
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-body">What callers could have worked out</span>
        <RevealedBar secret={secret} />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Who narrowed it</span>
        <div aria-label={`Who narrowed ${secret.label}`} role="group">
          {secret.narrowedBy.length === 0 ? (
            <p className="m-0 text-xs text-body">Nobody yet. Nothing has been revealed.</p>
          ) : (
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0 text-xs text-parchment">
              {secret.narrowedBy.map((n, i) => (
                <li key={`${n.at}-${i}`} data-testid="narrowed-by" className="inline-flex min-h-6 items-center rounded-full border border-line-strong bg-card px-2.5">
                  {nameOf(jacks, n.from)} · {n.bits} bits · <time dateTime={new Date(n.at).toISOString()}>{clock(n.at).slice(0, 5)}</time>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {canReseal && (
        <div className="flex flex-col gap-2">
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-8 items-center gap-2 self-start rounded-full bg-ink-red py-0 pl-1 pr-3.5 text-[13px] font-bold text-[#FFE9EA] shadow-[inset_0_-2px_0_rgba(0,0,0,.3),0_6px_14px_rgba(163,32,26,.35)] hover:bg-[#b8261f]">
              <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-[#7E1712] font-display text-xs shadow-[inset_0_0_0_2px_#C1352D]">
                S
              </span>
              Reseal
            </button>
          ) : (
            <div role="alertdialog" aria-label={`Reseal ${secret.label}`} className="space-y-2 rounded-lg border border-amber/60 bg-amber-soft p-3 text-[13px]">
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
            <p role="alert" className="m-0 text-[13px] text-possessed-text">
              {error}
            </p>
          )}
        </div>
      )}
    </article>
  );
}
