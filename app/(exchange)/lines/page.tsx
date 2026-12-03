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
import { Board } from "@/components/switchboard/board";
import { Cabinet, type BoardView, type PanelTab } from "@/components/switchboard/cabinet";
import { Whitelist } from "@/components/switchboard/whitelist";
import { Button } from "@/components/ui/button";
import { hotAgent, isAgent, lampOf, panelOfAgent, panelsOf, visualOf, type Visual } from "@/lib/board";
import { friendly } from "@/lib/errors";
import { nameOf } from "@/lib/format";
import type { Terms } from "@/lib/new-line";
import { agentOfKey, bestCellOf, buildBay, cellKey, defaultSelection, searchBay, waitingFor, whitelistOf, type Filter } from "@/lib/patchbay";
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
  // undefined: nobody picked yet (the default shows); null: the user picked an agent that has no line
  const [picked, setPicked] = useState<string | null>();
  const [focusPick, setFocusPick] = useState<string>();
  const [view, setView] = useState<BoardView>("cords");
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
  const selected = picked === null ? undefined : picked && all.some((c) => c?.key === picked) ? picked : fallback;
  const loaded = !!st && (feed.data !== undefined || feed.error !== undefined);
  useEffect(() => {
    if (loaded && picked === undefined && fallback) setPicked(fallback);
  }, [loaded, picked, fallback]);
  const cell = all.find((c) => c?.key === selected) ?? undefined;

  // Focus is always one agent: the one the user chose, else the agent of the selection, else the one most in need, else the first.
  const agents = useMemo(() => jacks.filter(isAgent), [jacks]);
  const agentIds = agents.map((a) => a.id).join("|");
  const focus = useMemo(() => {
    const ok = (id: string | undefined): id is string => !!id && agents.some((a) => a.id === id);
    const fromSel = agentOfKey(selected);
    return [focusPick, fromSel].find(ok) ?? hotAgent(agents, lines) ?? agents[0]?.id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPick, selected, agentIds, lines]);
  const { panels, tabs: hasTabs } = useMemo(() => panelsOf(agents), [agents]);
  const panel = (focus ? panelOfAgent(panels, focus) : undefined) ?? panels[0];
  const tabs: PanelTab[] = panels.map((p) => ({ panel: p, lamp: hasTabs ? lampOfAgents(p.agents.map((a) => a.id), lines, approvals) : "live" }));
  const ringing = useMemo(() => new Set((st?.pendingCalls ?? []).map((c) => c.to)), [st?.pendingCalls]);

  /** Selecting a line anywhere moves the focus to its agent. */
  const selectKey = (key: string | undefined) => {
    setPicked(key ?? null);
    const to = agentOfKey(key);
    if (to) setFocusPick(to);
  };
  const focusAgent = (id: string) => {
    setFocusPick(id);
    setPicked(bestCellOf(id, { ...input, lines, activity }) ?? null);
  };
  const countsOf = (ls: readonly { status: string; to: string }[]) => {
    const n: Record<Visual, number> = { live: 0, waiting: 0, possessed: 0, dead: 0 };
    for (const l of ls) {
      const v = visualOf(l.status as never);
      if (v) n[v] += 1;
    }
    return n;
  };
  const panelIds = new Set(panel?.agents.map((a) => a.id));
  const counts = countsOf(view === "cords" ? lines.filter((l) => panelIds.has(l.to)) : lines);
  const whitelist = focus ? whitelistOf(focus, lines, (id) => nameOf(jacks, id), activity) : [];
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
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="eyebrow">Switchboard · who rings whom</span>
          <h1 className="page-title sp-breathe">Number, please?</h1>
          <p className="m-0 text-sm leading-relaxed text-body">Each cord is a whitelisted line: one caller, one agent, a few allowed replies.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="primary">
            <Link href="/agents/new">
              <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.4} />
              Plug in an agent
            </Link>
          </Button>
          <Button variant="secondary" onClick={() => patch()}>
            Whitelist a caller
          </Button>
        </div>
      </header>

      {attention && <Attention count={attention.count} first={attention.first} onPick={() => selectKey(waitingFor(input))} />}
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}

      {!st ? (
        <p className="m-0 text-[13px] text-body">Connecting the switchboard…</p>
      ) : (
        <div data-testid="switchboard-split" className="@container">
        <div className="flex flex-wrap items-start gap-3.5">
          <Cabinet
            title={hasTabs ? `Panel · ${panel?.name ?? ""}` : "Board No. 1"}
            counts={counts}
            view={view}
            onView={setView}
            {...(hasTabs ? { tabs, activePanel: panel?.key, onPanel: (k: string) => {
              const p = panels.find((x) => x.key === k);
              const id = p ? hotAgent(p.agents, lines) : undefined;
              if (id) focusAgent(id);
            } } : {})}
          >
            {view === "cords" ? (
              focus && panel ? (
                <Board
                  agents={panel.agents}
                  jacks={jacks}
                  lines={lines}
                  approvals={approvals}
                  ringing={ringing}
                  activity={activity}
                  selectedId={cell?.line?.id}
                  onSelect={(l) => selectKey(cellKey(l.from, l.to))}
                  focus={focus}
                  onFocus={focusAgent}
                  onWhitelist={() => patch(focus)}
                  onList={() => setView("grid")}
                />
              ) : (
                <p className="m-0 text-[13px] text-body">No agent is plugged in yet.</p>
              )
            ) : (
              <>
                {full.crowded && <BayFilters query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />}
                <PatchBay bay={bay} selected={selected} filter={filter} onSelect={selectKey} onWhitelist={() => patch()} />
              </>
            )}
          </Cabinet>
          <div data-testid="switchboard-rail" className="sticky top-4 flex min-w-0 flex-[1_1_320px] flex-col gap-3 @min-[974px]:max-w-[360px]">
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
              if (cell) selectKey(cellKey(cell.from, cell.to));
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
          <Whitelist agent={jacks.find((j) => j.id === focus)} rows={whitelist} jacks={jacks} selectedKey={selected} onSelect={selectKey} onWhitelist={() => patch(focus)} />
          </div>
        </div>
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

function lampOfAgents(ids: readonly string[], lines: readonly import("@/lib/types").LineView[], approvals: readonly import("@/lib/types").Approval[]): "live" | "waiting" | "possessed" {
  const ls = ids.map((id) => lampOf(id, lines, approvals));
  return ls.includes("possessed") ? "possessed" : ls.includes("waiting") ? "waiting" : "live";
}
