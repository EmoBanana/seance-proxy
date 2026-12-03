"use client";
import { useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { nameOf, slash } from "@/lib/format";
import { tightenOnly, type Terms } from "@/lib/new-line";
import { decidable, hearing, requestTitle } from "@/lib/requests";
import type { Approval, CallResult, Jack, LineView, SealedConfigView } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface RequestsCardProps {
  requests: LineView[];
  owns: readonly string[];
  jacks: readonly Jack[] | undefined;
  approvals?: readonly Approval[];
  /** Calls, to read the question behind a familiar approval. */
  calls?: readonly CallResult[];
  sealed?: SealedConfigView | undefined;
  onApprove(id: string, changes: Partial<Terms>): Promise<void>;
  onDecline(id: string): Promise<void>;
  onDecide?(callId: string, approve: boolean): Promise<void>;
}

const Fact = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="flex min-w-[130px] flex-[1_1_130px] flex-col gap-1">
    <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{k}</dt>
    <dd className="m-0 text-[15px] text-parchment">{children}</dd>
  </div>
);

/** Requests the viewer can decide, and familiar approvals for their owner. `#requests` is the target of the banner. */
export function RequestsCard({ requests, owns, jacks, approvals = [], calls = [], sealed, onApprove, onDecline, onDecide }: RequestsCardProps) {
  const mine = decidable(requests, owns);
  const waiting = mine.length + approvals.length > 0;
  return (
    <section id="requests" aria-labelledby="req-h" className="flex min-w-0 flex-[1_1_340px] flex-col gap-[18px] rounded-[18px] border border-ink-brown bg-card p-7">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={cn("h-3 w-3 rounded-full", waiting ? "sp-flicker bg-amber shadow-[0_0_12px_#FFB547]" : "bg-ecto shadow-[0_0_12px_#8BFFCB]")} />
        <h2 id="req-h" className="eyebrow m-0">
          {waiting ? "Waiting at the exchange" : "Requests · at the exchange"}
        </h2>
      </div>
      {!waiting && <p className="m-0 text-[15px] leading-relaxed text-body">Nobody is waiting at the exchange.</p>}
      {mine.map((r) => (
        <RequestCard key={r.id} line={r} jacks={jacks} sealed={sealed} onApprove={onApprove} onDecline={onDecline} />
      ))}
      {approvals.map((a) => (
        <ApprovalCard key={a.callId} approval={a} jacks={jacks} question={calls.find((c) => c.id === a.callId)?.text} onDecide={onDecide} />
      ))}
    </section>
  );
}

function ApprovalCard({ approval: a, jacks, question, onDecide }: { approval: Approval; jacks: readonly Jack[] | undefined; question: string | undefined; onDecide: RequestsCardProps["onDecide"] }) {
  const [busy, setBusy] = useState(false);
  const run = async (approve: boolean) => {
    setBusy(true);
    try {
      await onDecide?.(a.callId, approve);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article data-testid="approval-card" className="flex flex-col gap-3.5 border-t border-line pt-4">
      <h3 className="m-0 font-display text-2xl font-normal leading-tight text-parchment">
        {nameOf(jacks, a.from)} asks your familiar: {question ? `“${question}”` : "a question"}
      </h3>
      {a.value && (
        <p className="m-0 text-[15px] text-body">
          The draft reply: <span className="rounded bg-ink px-2 py-0.5 font-typewriter text-gilt">{a.value}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button variant="approve" disabled={busy || !onDecide} onClick={() => run(true)}>
          Send
        </Button>
        <Button variant="secondary" disabled={busy || !onDecide} onClick={() => run(false)}>
          Don't answer
        </Button>
      </div>
    </article>
  );
}

function RequestCard({ line, jacks, sealed, onApprove, onDecline }: { line: LineView; jacks: readonly Jack[] | undefined; sealed: SealedConfigView | undefined; onApprove: RequestsCardProps["onApprove"]; onDecline: RequestsCardProps["onDecline"] }) {
  const requested: Terms = { allowedAnswers: line.allowedAnswers, budgetBits: Number(line.budgetBits), askFirst: line.askFirst };
  const [answers, setAnswers] = useState<string[]>(line.allowedAnswers);
  const [bits, setBits] = useState<number>(requested.budgetBits);
  const [ask, setAsk] = useState<boolean>(line.askFirst);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const from = nameOf(jacks, line.from);
  const to = nameOf(jacks, line.to);
  const never = sealed ? [...new Set([...sealed.everyone, ...(sealed.byJack[line.to] ?? [])])] : [];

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
    <article data-testid="request-card" aria-label={`Request: ${from} to ${to}`} className="flex flex-col gap-3.5 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <h3 className="m-0 font-display text-[30px] font-normal leading-[1.1] text-parchment">{requestTitle(line, jacks)}</h3>
      <p className="m-0 text-sm font-medium text-body">
        <Arrowed text={`${from} → ${to} · ${line.topics.join(", ")} · ${slash(line.allowedAnswers)} · ${requested.budgetBits} bits a week`} />
      </p>
      {line.reason && <blockquote className="slip m-0 rounded-lg px-4 py-3.5 font-typewriter text-[15px] leading-normal">“{line.reason}”</blockquote>}
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-3.5">
        <Fact k={`${from} would hear`}>
          <span className="font-typewriter">{hearing(line.allowedAnswers)}</span>
        </Fact>
        <Fact k="Budget">{requested.budgetBits} bits a week, then it hangs up</Fact>
        <Fact k="Topic">{line.topics.join(", ")}</Fact>
        <Fact k="Never on this jack">{never.length ? never.join(", ") : "Nothing beyond the house list"}</Fact>
      </dl>
      <fieldset className="m-0 space-y-2.5 border-0 p-0">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted">You may tighten it before approving</legend>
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
      <p className="m-0 text-[13px] leading-relaxed text-muted">Only {to} can open this line. The exchange never patches a cord on its own.</p>
    </article>
  );
}
