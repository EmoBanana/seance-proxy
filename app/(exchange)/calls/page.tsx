"use client";
import { flushSync } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CallCard } from "@/components/calls/call-card";
import { TryDrawer } from "@/components/calls/try-drawer";
import { LineMeters } from "@/components/calls/line-meters";
import { PageHeader } from "@/components/page-header";
import { friendly } from "@/lib/errors";
import { readTryOpen, tryOpenDefault, writeTryOpen } from "@/lib/guided";
import { mergeResults } from "@/lib/feed";
import { useSeance } from "@/lib/seance-context";
import type { CallResult } from "@/lib/types";
import { usePoll } from "@/lib/use-poll";

export default function CallsPage() {
  const s = useSeance();
  const st = s.state;
  const [local, setLocal] = useState<CallResult[]>([]);
  const [notice, setNotice] = useState<string>();
  // Bumped by Start over in the sandbox: a new key drops the old feed at once and fetches the reset one.
  const [round, setRound] = useState(0);
  const feed = usePoll((sig) => s.api.calls(0, sig), { key: `calls:${s.viewer ?? ""}:${round}`, enabled: !!st });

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

  // The drawer's open state lives here so the empty-feed hint can open it. The choice is kept in sessionStorage.
  const [tryChoice, setTryChoice] = useState<boolean | undefined>(() => readTryOpen());
  const tryOpen = tryChoice ?? tryOpenDefault(st?.mode, st?.status.slack.online);
  const setTryOpen = useCallback((open: boolean) => {
    setTryChoice(open);
    writeTryOpen(open);
  }, []);
  const openDrawer = () => {
    flushSync(() => setTryOpen(true));
    document.getElementById("try-drawer")?.scrollIntoView?.({ block: "start" });
    document.getElementById("question")?.focus({ preventScroll: true });
  };

  const onResults = useCallback(
    (rs: CallResult[]) => {
      setLocal((cur) => mergeResults(cur, rs));
      feed.refresh();
      s.refresh();
    },
    [feed, s],
  );
  const onFresh = useCallback(() => {
    setLocal([]);
    setNotice(undefined);
    setRound((n) => n + 1);
    s.refresh();
  }, [s]);

  return (
    <>
      <PageHeader eyebrow="The Line · live calls" title="Who's on the line?" intro="Every call, from Slack, the web or an MCP agent, comes back as a slip with one stamp." />
      {st && showComposer && <TryDrawer api={s.api} jacks={st.jacks} lines={st.lines} viewer={s.viewer} mode={st.mode} slackOnline={st.status.slack.online} feed={results} onResults={onResults} onFresh={onFresh} epoch={st.epoch} open={tryOpen} onOpenChange={setTryOpen} />}
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3.5">
        <section aria-labelledby="feed-title" className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
          <h2 id="feed-title" className="m-0 font-display text-[21px] font-normal text-parchment">
            Slips off the wire
          </h2>
          {results.length === 0 ? (
            <div className="flex flex-col gap-1">
              <p className="m-0 text-[13px] text-body">The switchboard is quiet.</p>
              <p className="m-0 text-xs text-muted">
                {showComposer ? (
                  <>
                    Tag an agent in Slack, or{" "}
                    <button type="button" onClick={openDrawer} className="inline-flex min-h-8 items-center rounded px-1 text-xs font-semibold text-gilt underline underline-offset-2">
                      try it without Slack
                    </button>
                  </>
                ) : (
                  "Tag an agent in Slack."
                )}
              </p>
            </div>
          ) : (
            <ol aria-label="Calls" className="m-0 flex list-none flex-col gap-3 p-0">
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
