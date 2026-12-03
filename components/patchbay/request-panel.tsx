"use client";
import { useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { nameOf, slash } from "@/lib/format";
import { tightenOnly, type Terms } from "@/lib/new-line";
import { hearing } from "@/lib/requests";
import type { Approval, Jack, LineView } from "@/lib/types";

export interface RequestPanelProps {
  line: LineView;
  jacks: readonly Jack[] | undefined;
  onApprove(id: string, changes: Partial<Terms>): Promise<void>;
  onDecline(id: string): Promise<void>;
}

/** A request the viewer may decide: what was asked, why, what the caller would hear, and Approve or Decline. */
export function RequestCard({ line, jacks, onApprove, onDecline }: RequestPanelProps) {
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
    <article data-testid="request-card" aria-label={`Request: ${from} to ${to}`} className="flex flex-col gap-4">
      <p className="m-0 text-sm font-medium text-body">
        <Arrowed text={`${from} → ${to} · ${line.topics.join(", ")} · ${slash(line.allowedAnswers)} · ${requested.budgetBits} bits a week`} />
      </p>
      {line.reason && <blockquote className="slip m-0 rounded-lg px-4 py-3.5 font-typewriter text-[15px] leading-normal">“{line.reason}”</blockquote>}
      <p className="m-0 text-sm leading-relaxed text-body">
        {from} would hear <strong className="font-semibold text-parchment">{hearing(line.allowedAnswers)}</strong>, with {requested.budgetBits} bits a week before the line hangs up.
      </p>
      <details className="rounded-[10px] border border-line bg-board px-3.5">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-gilt">Adjust before approving</summary>
        <fieldset className="m-0 space-y-2.5 border-0 px-0 pb-3.5 pt-0">
          <legend className="sr-only">You may tighten it before approving</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {line.allowedAnswers.map((a) => (
              <label key={a} className="flex min-h-11 items-center gap-2 text-sm text-parchment">
                <input type="checkbox" className="h-5 w-5 accent-ecto" checked={answers.includes(a)} onChange={() => toggle(a)} aria-label={`Allow ${a}`} />
                <span className="font-typewriter text-[13px]">{a}</span>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm text-parchment">
            <span className="w-32 shrink-0">Bits per week: {bits}</span>
            <Slider aria-label="Bits per week" min={Math.min(1, requested.budgetBits)} max={requested.budgetBits} step={1} value={bits} onChange={(e) => setBits(Number(e.target.value))} />
          </label>
          <label className="flex min-h-11 items-center gap-3 text-sm text-parchment">
            <Switch aria-label="Ask before answering" checked={ask} disabled={line.askFirst} onCheckedChange={setAsk} />
            Ask before answering{line.askFirst && " (requested on)"}
          </label>
        </fieldset>
      </details>
      {error && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button variant="approve" disabled={busy} onClick={approve}>
          Approve
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run(() => onDecline(line.id))}>
          Decline
        </Button>
      </div>
    </article>
  );
}

/** "Ana asks your familiar: “…”". */
export const approvalTitle = (a: Approval, jacks: readonly Jack[] | undefined, question: string | undefined): string => `${nameOf(jacks, a.from)} asks your familiar: ${question ? `“${question}”` : "a question"}`;

/** A familiar's draft reply waiting for its owner: the draft, Send and Don't answer. */
export function ApprovalCard({ approval: a, title, onDecide }: { approval: Approval; title?: string; onDecide(callId: string, approve: boolean): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const run = async (approve: boolean) => {
    setBusy(true);
    try {
      await onDecide(a.callId, approve);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article data-testid="approval-card" className="flex flex-col gap-3.5">
      {title && <h3 className="m-0 font-display text-xl font-normal leading-tight text-parchment">{title}</h3>}
      {a.value && (
        <p className="m-0 text-[15px] text-body">
          The draft reply: <span className="rounded bg-ink px-2 py-0.5 font-typewriter text-gilt">{a.value}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button variant="approve" disabled={busy} onClick={() => run(true)}>
          Send
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run(false)}>
          Don't answer
        </Button>
      </div>
    </article>
  );
}
