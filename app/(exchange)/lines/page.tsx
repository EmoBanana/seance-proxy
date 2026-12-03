"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { NewLineSheet } from "@/components/lines/new-line-sheet";
import { Attention, attentionOf } from "@/components/patchbay/attention";
import { BayFilters } from "@/components/patchbay/filters";
import { PatchBay } from "@/components/patchbay/patch-bay";
import { SidePanel } from "@/components/patchbay/side-panel";
import { Button } from "@/components/ui/button";
import { friendly } from "@/lib/errors";
import type { Terms } from "@/lib/new-line";
import { buildBay, cellKey, defaultSelection, searchBay, waitingFor, type Filter } from "@/lib/patchbay";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

export default function LinesPage() {
  const s = useSeance();
  // A new viewer starts from their own default selection.
  return (
    <Suspense fallback={null}>
      <Switchboard key={s.viewer ?? ""} />
    </Suspense>
  );
}

function Switchboard() {
  const s = useSeance();
  const st = s.state;
  const request = useSearchParams().get("request");
  const [sheet, setSheet] = useState(false);
  const [initialTo, setInitialTo] = useState<string | undefined>();
  const [notice, setNotice] = useState<string>();
  const [picked, setPicked] = useState<string>();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const settings = usePoll((sig) => s.api.settings(sig), { key: `settings:${s.viewer ?? ""}`, everyMs: 30_000, enabled: !!st });
  const feed = usePoll((sig) => s.api.calls(0, sig), { key: `lines-calls:${s.viewer ?? ""}`, enabled: !!st });

  // Refusal routes link to /lines?request=<jack>: open the sheet pointed at that target.
  useEffect(() => {
    if (request && st && !sheet) {
      setInitialTo(request);
      setSheet(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, !!st]);

  const jacks = st?.jacks ?? [];
  const owns = st?.owns ?? [];
  const lines = st?.lines ?? [];
  const requests = st?.requests ?? [];
  const approvals = st?.approvals ?? [];
  const results = feed.data?.results ?? [];
  const activity = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of results) if (r.lineId) m.set(r.lineId, Math.max(m.get(r.lineId) ?? 0, r.updatedAt));
    return m;
  }, [results]);

  const full = useMemo(() => buildBay({ jacks, lines, approvals, viewer: s.viewer, pending: st?.pendingCalls ?? [], activity }), [jacks, lines, approvals, s.viewer, st?.pendingCalls, activity]);
  const bay = useMemo(() => searchBay(full, query), [full, query]);
  const input = { requests, owns, approvals };
  const fallback = defaultSelection(full, { ...input, activity });
  const all = full.cells.flat();
  // The user's pick wins while it is still on the grid; until the first calls have arrived the default may still move.
  const selected = picked && all.some((c) => c?.key === picked) ? picked : fallback;
  const loaded = !!st && (feed.data !== undefined || feed.error !== undefined);
  useEffect(() => {
    if (loaded && picked === undefined && fallback) setPicked(fallback);
  }, [loaded, picked, fallback]);
  const cell = all.find((c) => c?.key === selected) ?? undefined;
  const attention = st ? attentionOf(requests, owns, approvals, jacks) : null;

  const act = async (fn: () => Promise<unknown>) => {
    setNotice(undefined);
    try {
      await fn();
      s.refresh();
    } catch (e) {
      setNotice(friendly(e).message);
    }
  };
  const patch = (to?: string) => {
    setInitialTo(to);
    setSheet(true);
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2.5">
          <span className="eyebrow">Switchboard</span>
          <h1 className="page-title">Number, please?</h1>
          <p className="m-0 text-base leading-relaxed text-body">Each jack joins one caller to one agent. A lit jack is a whitelisted line.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="primary">
            <Link href="/agents/new">
              <Plus aria-hidden className="h-4 w-4" strokeWidth={2.4} />
              Plug in an agent
            </Link>
          </Button>
          <Button variant="secondary" onClick={() => patch()}>
            Whitelist a caller
          </Button>
        </div>
      </header>

      {attention && <Attention count={attention.count} first={attention.first} onPick={() => setPicked(waitingFor(input))} />}
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}

      {!st ? (
        <p className="m-0 text-sm text-body">Connecting the switchboard…</p>
      ) : (
        <div className="flex flex-wrap items-start gap-[22px]">
          <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
            {full.crowded && <BayFilters query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />}
            <PatchBay bay={bay} selected={selected} filter={filter} onSelect={setPicked} onWhitelist={() => patch()} />
          </div>
          <SidePanel
            cell={cell}
            requests={requests}
            owns={owns}
            approvals={approvals}
            jacks={jacks}
            viewer={s.viewer}
            calls={results}
            sealed={settings.data?.sealed}
            onApprove={async (id, changes: Partial<Terms>) => {
              try {
                await s.api.approveLine(id, changes);
              } catch (e) {
                throw friendly(e);
              }
              if (cell) setPicked(cellKey(cell.from, cell.to));
              s.refresh();
            }}
            onDecline={async (id) => {
              try {
                await s.api.declineLine(id);
              } catch (e) {
                throw friendly(e);
              }
              s.refresh();
            }}
            onDecide={async (callId, approve) => {
              await act(() => s.api.approval(callId, approve));
              feed.refresh();
            }}
            onClose={(id) => void act(() => s.api.closeLine(id))}
            onRelease={(id) => void act(() => s.api.releaseLine(id))}
            onSubmitLine={async (mode, body) => {
              if (mode === "open") await s.api.openLine(body);
              else await s.api.requestLine(body);
              s.refresh();
            }}
          />
        </div>
      )}
      {st && (
        <NewLineSheet
          key={`${sheet}:${initialTo ?? ""}`}
          open={sheet}
          onOpenChange={(o) => {
            setSheet(o);
            if (!o && request) window.history.replaceState(null, "", "/lines");
          }}
          viewer={s.viewer}
          owns={owns}
          jacks={jacks}
          sealed={settings.data?.sealed}
          {...(initialTo ? { initialTo } : {})}
          onSubmit={async (mode, body) => {
            if (mode === "open") await s.api.openLine(body);
            else await s.api.requestLine(body);
            setSheet(false);
            s.refresh();
          }}
        />
      )}
    </>
  );
}
