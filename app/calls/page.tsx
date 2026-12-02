"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CallCard } from "@/components/calls/call-card";
import { CandleRow } from "@/components/calls/candles";
import { Composer } from "@/components/calls/composer";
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
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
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
  const ringing = useMemo(() => new Set([...(st?.pendingCalls ?? []).map((c) => c.to), ...waiting]), [st?.pendingCalls, waiting]);
  const approvals = useMemo(() => new Set((st?.approvals ?? []).map((a) => a.callId)), [st?.approvals]);
  const showComposer = st ? st.mode === "sandbox" || s.viewer === "admin" : false;

  const onResults = useCallback((rs: CallResult[]) => {
    setLocal((cur) => mergeResults(cur, rs));
    feed.refresh();
    s.refresh();
  }, [feed, s]);

  return (
    <>
      <PageHeader title="Live calls" subtitle="Every question, and what the switchboard did with it." />
      {st && (
        <div className="mb-6">
          <CandleRow jacks={st.jacks} ringing={ringing} />
        </div>
      )}
      {st && showComposer && (
        <div className="mb-6">
          <Composer api={s.api} jacks={st.jacks} onResults={onResults} onWaiting={setWaiting} />
        </div>
      )}
      {notice && (
        <p role="alert" className="mb-4 text-sm text-red">
          {notice}
        </p>
      )}
      <div className="space-y-3" aria-label="Calls">
        {results.length === 0 ? (
          <p className="text-sm text-muted">The switchboard is quiet.</p>
        ) : (
          results.map((r) => (
            <CallCard
              key={r.id}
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
          ))
        )}
      </div>
    </>
  );
}
