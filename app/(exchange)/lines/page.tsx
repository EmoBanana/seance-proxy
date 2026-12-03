"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { NewLineSheet } from "@/components/lines/new-line-sheet";
import { Board } from "@/components/switchboard/board";
import { Directory } from "@/components/switchboard/directory";
import { HowToRead } from "@/components/switchboard/how-to-read";
import { PanelToolbar } from "@/components/switchboard/panel-toolbar";
import { PatchCard } from "@/components/switchboard/patch-card";
import { RequestBanner } from "@/components/switchboard/request-banner";
import { RequestsCard } from "@/components/switchboard/requests-card";
import { Button } from "@/components/ui/button";
import { defaultFocus, defaultSelection, findJack, isAgent, isDrawn, lampOf, layoutBoard, panelOfAgent, panelsOf, visualOf, worstOf } from "@/lib/board";
import { friendly } from "@/lib/errors";
import type { Terms } from "@/lib/new-line";
import { decidable } from "@/lib/requests";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

export default function LinesPage() {
  return (
    <Suspense fallback={null}>
      <Switchboard />
    </Suspense>
  );
}

function Switchboard() {
  const s = useSeance();
  const st = s.state;
  const params = useSearchParams();
  const request = params.get("request");
  const [sheet, setSheet] = useState(false);
  const [initialTo, setInitialTo] = useState<string | undefined>();
  const [notice, setNotice] = useState<string>();
  const [view, setView] = useState<"board" | "list">("board");
  const [panelKey, setPanelKey] = useState<string>();
  const [focusChoice, setFocusChoice] = useState<string | null | undefined>(undefined);
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState("");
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
  const approvals = st?.approvals ?? [];
  const results = feed.data?.results ?? [];
  const ringing = useMemo(() => new Set((st?.pendingCalls ?? []).map((c) => c.to)), [st?.pendingCalls]);
  const agents = useMemo(() => jacks.filter(isAgent), [jacks]);
  const { panels, tabs } = useMemo(() => panelsOf(agents), [agents]);
  const panel = panels.find((p) => p.key === panelKey) ?? panels[0];
  const activity = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of results) if (r.lineId) m.set(r.lineId, Math.max(m.get(r.lineId) ?? 0, r.updatedAt));
    return m;
  }, [results]);

  const panelAgents = panel?.agents ?? [];
  const cords = useMemo(() => layoutBoard(panelAgents, lines, activity).cords, [panelAgents, lines, activity]);
  const focus = focusChoice === undefined ? defaultFocus(cords) : panelAgents.some((a) => a.id === focusChoice) ? focusChoice : null;
  const panelIds = new Set(panelAgents.map((a) => a.id));
  const inPanel = lines.filter((l) => panelIds.has(l.to));
  const selectedLine = lines.find((l) => l.id === selected && isDrawn(l)) ?? lines.find((l) => l.id === defaultSelection(inPanel.length ? inPanel : lines, activity));
  const lastCall = selectedLine ? results.filter((r) => r.lineId === selectedLine.id).sort((a, b) => b.createdAt - a.createdAt)[0] : undefined;

  const mineRequests = decidable(st?.requests ?? [], owns);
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
  const pickPanel = (key: string) => {
    setPanelKey(key);
    setFocusChoice(undefined);
  };
  const search = (q: string) => {
    setQuery(q);
    const id = findJack(q, agents, jacks, lines);
    const p = id ? panelOfAgent(panels, id) : undefined;
    if (id && p) {
      setPanelKey(p.key);
      setFocusChoice(id);
      setView("board");
    }
  };
  const openLine = (id: string) => {
    const l = lines.find((x) => x.id === id);
    const p = l ? panelOfAgent(panels, l.to) : undefined;
    setSelected(id);
    if (p && p.key !== panel?.key) pickPanel(p.key);
    document.getElementById("patch")?.scrollIntoView({ block: "start" });
  };

  const directoryAgents = tabs && view === "list" ? panelAgents : agents;
  const title = tabs ? `Panel · ${panel?.name}` : "The Midnight Exchange · Board No. 1";

  return (
    <>
      {st && <RequestBanner requests={mineRequests} approvals={approvals} jacks={jacks} />}

      <header className="flex flex-wrap items-stretch gap-x-9 gap-y-6">
        <div className="flex min-w-0 flex-[999_1_480px] flex-col justify-center gap-4">
          <span className="eyebrow">Switchboard · who may ring whom</span>
          <h1 className="page-title sp-breathe !text-[clamp(44px,6vw,72px)] !leading-none">Number, please?</h1>
          <p className="m-0 max-w-[620px] text-lg leading-relaxed text-body">Every agent is a jack. Every cord is a whitelisted line between one caller and one agent, and only the replies on its tag can travel down it. Callers never see a file.</p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button asChild variant="primary">
              <Link href="/agents/new">
                <Plus aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.4} />
                Plug in an agent
              </Link>
            </Button>
            <Button variant="secondary" onClick={() => patch()}>
              Whitelist a caller
            </Button>
          </div>
        </div>
        <HowToRead />
      </header>

      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}
      {!st ? (
        <p className="m-0 text-sm text-body">Connecting the switchboard…</p>
      ) : (
        <>
          {tabs && (
            <PanelToolbar
              tabs={panels.map((p) => ({ panel: p, lamp: worstOf(lines.filter((l) => p.agents.some((a) => a.id === l.to)).map((l) => visualOf(l.status)).filter((v) => v !== null)) }))}
              active={panel?.key ?? ""}
              onPick={pickPanel}
              query={query}
              onQuery={search}
              view={view}
              onView={setView}
            />
          )}
          {(!tabs || view === "board") && (
            <Board
              title={title}
              agents={panelAgents}
              jacks={jacks}
              lines={lines}
              approvals={approvals}
              ringing={ringing}
              activity={activity}
              selectedId={selectedLine?.id}
              onSelect={setSelected}
              focus={focus}
              onFocus={setFocusChoice}
              onWhitelist={() => patch()}
              onList={() => setView("list")}
            />
          )}
          <div id="patch" className="flex scroll-mt-6 flex-wrap items-stretch gap-6">
            {selectedLine && <PatchCard line={selectedLine} jacks={jacks} owns={owns} lastCall={lastCall} onClose={(id) => act(() => s.api.closeLine(id))} />}
            <RequestsCard
              requests={st.requests}
              owns={owns}
              jacks={jacks}
              approvals={approvals}
              calls={results}
              sealed={settings.data?.sealed}
              onApprove={async (id, changes: Partial<Terms>) => {
                try {
                  await s.api.approveLine(id, changes);
                } catch (e) {
                  throw friendly(e);
                }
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
            />
          </div>
          <Directory
            agents={directoryAgents}
            jacks={jacks}
            lines={lines.filter((l) => directoryAgents.some((a) => a.id === l.to))}
            approvals={approvals}
            owns={owns}
            settings={settings.data}
            onOpen={(l) => openLine(l.id)}
            onClose={(id) => act(() => s.api.closeLine(id))}
            onRelease={(id) => act(() => s.api.releaseLine(id))}
            onPatch={(jack) => patch(jack)}
          />
        </>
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
