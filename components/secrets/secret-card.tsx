"use client";
import { useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { RevealedBar } from "@/components/revealed-bar";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { clock, nameOf } from "@/lib/format";
import type { Jack, SecretView } from "@/lib/types";

export interface SecretCardProps {
  secret: SecretView;
  jacks: readonly Jack[] | undefined;
  /** "Ben → FinOps" for a line ID, when known. */
  lineName(id: string): string | undefined;
  canReseal: boolean;
  onReseal(key: string): Promise<void>;
}

export function SecretCard({ secret, jacks, lineName, canReseal, onReseal }: SecretCardProps) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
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
    <Card data-testid="secret-card" data-key={secret.key} aria-labelledby={`s-${secret.key}`} className="space-y-4">
      <CardTitle id={`s-${secret.key}`}>{secret.label}</CardTitle>
      <RevealedBar secret={secret} />
      <section aria-label={`Who narrowed ${secret.label}`}>
        <h4 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Who narrowed it</h4>
        {secret.narrowedBy.length === 0 ? (
          <p className="text-sm text-muted">Nobody yet. Nothing has been revealed.</p>
        ) : (
          <ul className="space-y-1 text-sm text-ink">
            {secret.narrowedBy.map((n, i) => (
              <li key={`${n.at}-${i}`} data-testid="narrowed-by">
                {nameOf(jacks, n.from)}
                {n.lineId && lineName(n.lineId) ? <> on <Arrowed text={lineName(n.lineId) as string} /></> : ""} · {n.bits} bits · <time dateTime={new Date(n.at).toISOString()}>{clock(n.at)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
      {canReseal && (
        <div>
          {!confirm ? (
            <Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>
              Reseal
            </Button>
          ) : (
            <div role="alertdialog" aria-label={`Reseal ${secret.label}`} className="space-y-2 rounded-lg border border-amber/50 bg-amber-soft p-3 text-sm">
              <p className="text-ink">Reseal forgets what anyone could know about this secret, for example at the start of a new quarter. Anyone could then ask again.</p>
              <div className="flex gap-2">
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
            <p role="alert" className="mt-2 text-sm text-red">
              {error}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
