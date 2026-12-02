"use client";
import { useState } from "react";
import { Arrow, Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { nameOf, slash } from "@/lib/format";
import { tightenOnly, type Terms } from "@/lib/new-line";
import type { Jack, LineView } from "@/lib/types";

export interface RequestsStripProps {
  requests: LineView[];
  owns: readonly string[];
  jacks: readonly Jack[] | undefined;
  onApprove(id: string, changes: Partial<Terms>): Promise<void>;
  onDecline(id: string): Promise<void>;
}

/** Requested lines waiting for the owner. Shown only for targets the viewer owns. */
export function RequestsStrip({ requests, owns, jacks, onApprove, onDecline }: RequestsStripProps) {
  const mine = requests.filter((r) => r.status === "REQUESTED" && owns.includes(r.to));
  if (mine.length === 0) return null;
  return (
    <section aria-labelledby="requests-h" className="mb-6">
      <h2 id="requests-h" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
        Requests
      </h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {mine.map((r) => (
          <RequestCard key={r.id} line={r} jacks={jacks} onApprove={onApprove} onDecline={onDecline} />
        ))}
      </div>
    </section>
  );
}

function RequestCard({ line, jacks, onApprove, onDecline }: { line: LineView; jacks: readonly Jack[] | undefined; onApprove: RequestsStripProps["onApprove"]; onDecline: RequestsStripProps["onDecline"] }) {
  const requested: Terms = { allowedAnswers: line.allowedAnswers, budgetBits: Number(line.budgetBits), askFirst: line.askFirst };
  const [answers, setAnswers] = useState<string[]>(line.allowedAnswers);
  const [bits, setBits] = useState<number>(requested.budgetBits);
  const [ask, setAsk] = useState<boolean>(line.askFirst);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const from = nameOf(jacks, line.from);
  const to = nameOf(jacks, line.to);

  const toggle = (a: string) => setAnswers((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : line.allowedAnswers.filter((x) => cur.includes(x) || x === a)));
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const approve = () => {
    const t = tightenOnly(requested, { allowedAnswers: answers, budgetBits: bits, askFirst: ask });
    if (!t.ok) return setError(t.error);
    return run(() => onApprove(line.id, t.changes));
  };

  return (
    <Card data-testid="request-card" aria-label={`Request: ${from} to ${to}`} className="space-y-3">
      <p className="text-sm font-medium text-ink">
        <Arrowed text={`${from} → ${to} · ${line.topics.join(", ")} · ${slash(line.allowedAnswers)} · ${requested.budgetBits} bits a week`} />
      </p>
      {line.reason && <p className="text-sm italic text-muted">“{line.reason}”</p>}
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium uppercase tracking-wide text-muted">You may tighten it before approving</legend>
        <div className="flex flex-wrap gap-3">
          {line.allowedAnswers.map((a) => (
            <label key={a} className="flex items-center gap-1.5 text-sm text-ink">
              <input type="checkbox" className="accent-teal" checked={answers.includes(a)} onChange={() => toggle(a)} aria-label={`Allow ${a}`} />
              <span className="font-mono text-xs">{a}</span>
            </label>
          ))}
        </div>
        <label className="flex items-center gap-3 text-sm text-ink">
          <span className="w-28 shrink-0">Bits per week: {bits}</span>
          <Slider aria-label="Bits per week" min={Math.min(1, requested.budgetBits)} max={requested.budgetBits} step={1} value={bits} onChange={(e) => setBits(Number(e.target.value))} />
        </label>
        <label className="flex items-center gap-3 text-sm text-ink">
          <Switch aria-label="Ask before answering" checked={ask} disabled={line.askFirst} onCheckedChange={setAsk} />
          Ask before answering{line.askFirst && " (requested on)"}
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="primary" size="sm" disabled={busy} onClick={approve}>
          Approve
        </Button>
        <Button variant="danger" size="sm" disabled={busy} onClick={() => run(() => onDecline(line.id))}>
          Decline
        </Button>
      </div>
    </Card>
  );
}
