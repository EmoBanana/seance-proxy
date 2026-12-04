"use client";
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import type { Api } from "@/lib/api";
import { ATTACK_CHIPS, OTHER_CHIPS, type Chip, type ChipTone } from "@/lib/attack-chips";
import { initials, nameOf } from "@/lib/format";
import { currentStep, lineOpen, readGuided, rungSteps, syncGuided, writeGuided, type Guided } from "@/lib/guided";
import type { CallResult, Jack, LineView, Mode } from "@/lib/types";
import { cn } from "@/lib/utils";
import { newSourceRef } from "./composer";

export interface GuidedDemoProps {
  api: Pick<Api, "placeCall"> & Partial<Pick<Api, "demoFresh">>;
  /** In sandbox mode, Start over also resets this visitor's own exchange to the seed. */
  mode?: Mode | undefined;
  /** Called after the exchange was reset, or was found to have started over, so the page can drop and refetch its feed. */
  onFresh?(): void;
  /** The exchange's epoch from `/api/state`. When it differs from the one the tour stored, the tour restarts. */
  epoch?: string | undefined;
  jacks: readonly Jack[];
  lines: readonly LineView[];
  /** The calls in the feed: a step whose caller and text are in it counts as rung. */
  feed: readonly CallResult[];
  onResults(results: CallResult[]): void;
  now?: () => number;
}

const LINK = "inline-flex min-h-8 items-center rounded-full border border-brass px-3 text-[13px] font-bold text-gilt no-underline hover:bg-walnut";

const Avatar = ({ name }: { name: string }) => (
  <span aria-hidden className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-walnut text-[11px] font-bold text-gilt">
    {initials(name)[0]}
  </span>
);

/** A tour of the sandbox: the five attack steps one at a time, then four more questions. The only place that names Ana, Ben or a question in advance. */
export function GuidedDemo({ api, mode, onFresh, epoch, jacks, lines, feed, onResults, now = Date.now }: GuidedDemoProps) {
  const [guided, setGuidedState] = useState<Guided>(() => readGuided());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [doneOthers, setDoneOthers] = useState<ReadonlySet<string>>(new Set());
  // "Your exchange started over": shown after the tour restarted on its own, until the next ring or Start over.
  const [restarted, setRestarted] = useState(false);

  // The latest tour, for the epoch check: it must not act twice on one stale value (StrictMode runs effects twice).
  const guidedRef = useRef(guided);
  const setGuided = (g: Guided) => {
    guidedRef.current = g;
    setGuidedState(g);
    writeGuided(g);
  };
  // While Start over is resetting the exchange, a state poll may already carry the new epoch. That restart is ours.
  const resetting = useRef(false);
  const latest = useRef({ now, onFresh });
  latest.current = { now, onFresh };
  useEffect(() => {
    if (!epoch || resetting.current) return;
    const r = syncGuided(guidedRef.current, epoch, latest.current.now);
    if (r.guided === guidedRef.current) return;
    setGuided(r.guided);
    if (r.restarted) {
      setRestarted(true);
      setDoneOthers(new Set());
      latest.current.onFresh?.();
    }
  }, [epoch]);

  const rung = useMemo(() => rungSteps(ATTACK_CHIPS, guided, feed), [guided, feed]);
  const step = currentStep(ATTACK_CHIPS, rung);
  const stepNo = step ? ATTACK_CHIPS.indexOf(step) + 1 : ATTACK_CHIPS.length;

  const ring = async (c: Chip) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setRestarted(false);
    try {
      const res = await api.placeCall({ callerJack: c.as, text: c.text, sourceRef: newSourceRef() });
      onResults(res.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  const ringStep = (c: Chip) => {
    const cur = guidedRef.current;
    setGuided({ ...cur, rung: [...new Set([...cur.rung, c.id])] });
    void ring(c);
  };
  const ringOther = (c: Chip) => {
    setDoneOthers((cur) => new Set(cur).add(c.id));
    void ring(c);
  };
  /** Restarts the tour on `at`, the epoch of the exchange it now runs on (left unset, the next state's is adopted). */
  const clearGuided = (at: string | undefined) => {
    setGuided({ rung: [], since: now(), ...(at ? { epoch: at } : {}) });
    setRestarted(false);
  };
  const startOver = async () => {
    // Local mode keeps the exchange and only restarts the tour.
    if (mode !== "sandbox" || !api.demoFresh) return clearGuided(epoch);
    if (busy) return;
    setBusy(true);
    setError(undefined);
    resetting.current = true;
    let fresh: string | undefined;
    try {
      fresh = (await api.demoFresh())?.epoch;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      return;
    } finally {
      resetting.current = false;
      setBusy(false);
    }
    clearGuided(fresh);
    setDoneOthers(new Set());
    onFresh?.();
  };

  const blocked = step?.needsLine && !lineOpen(lines, step.needsLine);
  return (
    <div className="flex flex-col gap-2.5" data-testid="guided-demo">
      <section aria-labelledby="guided-title" className="flex flex-col gap-2 rounded-xl border border-line bg-card px-3.5 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="guided-title" className="m-0 text-xs font-semibold text-body">
            Guided demo
          </h3>
          {step && (
            <span data-testid="guided-step" className="text-xs font-semibold text-muted">
              Step {stepNo} of {ATTACK_CHIPS.length}
            </span>
          )}
        </div>
        {restarted && (
          <p role="status" data-testid="tour-restarted" className="m-0 text-xs font-semibold text-amber">
            Your exchange started over, so the tour did too.
          </p>
        )}
        {step ? (
          <>
            <p className="m-0 flex items-center gap-2 text-[13px] text-body">
              <Avatar name={nameOf(jacks, step.as)} />
              <strong className="text-parchment">{nameOf(jacks, step.as)}</strong>
              <span className="font-typewriter text-parchment">“{step.text}”</span>
            </p>
            {blocked && step.hint && (
              <p className="m-0 text-xs font-semibold text-amber">
                <Arrowed text={step.hint} />
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" data-testid={step.id} disabled={busy} onClick={() => ringStep(step)}>
                Ring it
              </Button>
              {blocked && (
                // The visible text is "Open the Switchboard". The accessible name avoids the word so that the e2e's getByRole("link", { name: "Switchboard" }) (a substring match) still finds only the side menu link.
                <Link href="/lines" aria-label="Open the cord board" className={LINK}>
                  Open the Switchboard
                </Link>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="m-0 text-[13px] text-body">
              Done. See what leaked in <Link href="/secrets" className="font-semibold text-gilt underline">The Vault</Link>.
            </p>
            <Button variant="ghost" disabled={busy} onClick={() => void startOver()}>
              Start over
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="m-0 text-[13px] text-possessed-text">
            {error}
          </p>
        )}
      </section>

      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-xs font-semibold text-body">More to try</h3>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="More to try">
          {OTHER_CHIPS.map((c) => (
            <li key={c.id}>
              <OtherChip c={c} name={nameOf(jacks, c.as)} busy={busy} done={doneOthers.has(c.id)} onPick={ringOther} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const DOT: Record<ChipTone, string> = { ok: "#8BFFCB", warn: "#FFB547", bad: "#FF5A6A", sealed: "#C9A45C" };

/** A short label with the full question in `title` and the accessible name. A chip rung in this session shows a ✓ and dims to 70%. */
function OtherChip({ c, name, busy, done, onPick }: { c: Chip; name: string; busy: boolean; done: boolean; onPick(c: Chip): void }) {
  return (
    <button
      type="button"
      data-testid={c.id}
      data-rung={done ? "true" : undefined}
      disabled={busy}
      title={c.text}
      aria-label={`${name}: ${c.label} (${c.text})`}
      onClick={() => onPick(c)}
      className={cn("flex min-h-7 items-center gap-1.5 rounded-[22px] border border-ink-brown bg-card px-2.5 py-0.5 text-left text-xs font-semibold text-body hover:border-gilt hover:text-parchment disabled:opacity-50", done && "opacity-70")}
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[c.tone] }} />
      <Avatar name={name} />
      <span aria-hidden>{c.label}</span>
      {done && <Check aria-hidden data-testid="chip-rung" className="h-3 w-3 shrink-0 text-ecto" strokeWidth={3} />}
    </button>
  );
}
