"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CallCard } from "@/components/calls/call-card";
import { Composer } from "@/components/calls/composer";
import { LineMeters } from "@/components/calls/line-meters";
import { PageHeader } from "@/components/page-header";
import { friendly } from "@/lib/errors";
import { mergeResults } from "@/lib/feed";
import { useSeance } from "@/lib/seance-context";
import type { CallResult } from "@/lib/types";
import { usePoll } from "@/lib/use-poll";

export default function CallsPage() {
  const s = useSeance();
  const st = s.state;
  const [local, setLocal] = useState<CallResult[]>([]);
  const [notice, setNotice] = useState<string>();
  const feed = usePoll((sig) => s.api.calls(0, sig), { key: `calls:${s.viewer ?? ""}`, enabled: !!st });

  // Results the composer got back for someone else's call are not in this viewer's feed. Keep them fresh by asking as the caller.
  const localRef = useRef(local);
  localRef.current = local;
  useEffect(() => {
    const t = setInterval(async () => {
      const pending = localRef.current.filter((r) => r.status === "PENDING");
      if (pending.length === 0) return;
      const fresh = await Promise.all(pending.map((r) => s.api.callAs(r.id, r.from).catch(() => undefined)));
      const got = fresh.filter((x): x is CallResult => !!x && x.status !== "PENDING");
      if (got.length) setLocal((cur) => mergeResults(cur, got));
    }, 1500);
    return () => clearInterval(t);
  }, [s.api]);

  const results = useMemo(() => mergeResults(feed.data?.results ?? [], local), [feed.data, local]);
  const approvals = useMemo(() => new Set((st?.approvals ?? []).map((a) => a.callId)), [st?.approvals]);
  const showComposer = st ? st.mode === "sandbox" || s.viewer === "admin" : false;

  // Slips that arrive after the page has loaded materialise out of a blur; the ones already there do not.
  const known = useRef<Set<string> | null>(null);
  if (known.current === null && feed.data) known.current = new Set(results.map((r) => r.id));
  const fresh = new Set(results.filter((r) => known.current && !known.current.has(r.id)).map((r) => r.id));
  useEffect(() => {
    if (known.current) for (const r of results) known.current.add(r.id);
  });

  const onResults = useCallback(
    (rs: CallResult[]) => {
      setLocal((cur) => mergeResults(cur, rs));
      feed.refresh();
      s.refresh();
    },
    [feed, s],
  );

  return (
    <>
      <PageHeader eyebrow="Live calls · the line" title="Who's on the line?" intro="Every question rings through the exchange and comes back as a slip with one stamp on it. Try to make a vault spill. The worst you'll get is a polite refusal, and the owner gets a receipt either way." />
      {st && showComposer && <Composer api={s.api} jacks={st.jacks} onResults={onResults} />}
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-7">
        <section aria-labelledby="feed-title" className="flex min-w-0 flex-[999_1_520px] flex-col gap-[18px]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
            <h2 id="feed-title" className="m-0 font-display text-[30px] font-normal text-parchment">
              Slips off the wire
            </h2>
            <span className="text-sm text-muted">Newest first · every slip is in the ledger</span>
          </div>
          {results.length === 0 ? (
            <p className="m-0 text-sm text-body">The switchboard is quiet.</p>
          ) : (
            <ol aria-label="Calls" className="m-0 flex list-none flex-col gap-[18px] p-0">
              {results.map((r) => (
                <li key={r.id} className={`odd:-rotate-[0.5deg] even:rotate-[0.5deg] ${fresh.has(r.id) ? "sp-materialize" : ""}`}>
                  <CallCard
                    result={r}
                    jacks={st?.jacks}
                    canDecide={approvals.has(r.id)}
                    onDecide={async (id, approve) => {
                      setNotice(undefined);
                      try {
                        await s.api.approval(id, approve);
                        feed.refresh();
                        s.refresh();
                      } catch (e) {
                        setNotice(friendly(e).message);
                      }
                    }}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
        <LineMeters lines={st?.lines ?? []} jacks={st?.jacks} />
      </div>
    </>
  );
}
