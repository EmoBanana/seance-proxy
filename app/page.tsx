"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { LinePanel } from "@/components/lines/line-panel";
import { LinesTable } from "@/components/lines/lines-table";
import { NewLineSheet } from "@/components/lines/new-line-sheet";
import { RequestsStrip } from "@/components/lines/requests-strip";
import { SeanceTable } from "@/components/lines/seance-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { friendly } from "@/lib/errors";
import type { Terms } from "@/lib/new-line";
import { useSeance } from "@/lib/seance-context";
import type { LineView } from "@/lib/types";
import { usePoll } from "@/lib/use-poll";

export default function LinesPage() {
  return (
    <Suspense fallback={null}>
      <Lines />
    </Suspense>
  );
}

function Lines() {
  const s = useSeance();
  const st = s.state;
  const params = useSearchParams();
  const request = params.get("request");
  const [sheet, setSheet] = useState(false);
  const [initialTo, setInitialTo] = useState<string | undefined>();
  const [panelId, setPanelId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>();
  const settings = usePoll((sig) => s.api.settings(sig), { key: `settings:${s.viewer ?? ""}`, everyMs: 30_000, enabled: !!st });

  // Refusal routes link to /lines?request=<jack>: open the sheet pointed at that target.
  useEffect(() => {
    if (request && st && !sheet) {
      setInitialTo(request);
      setSheet(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, !!st]);

  const ringing = useMemo(() => new Set((st?.pendingCalls ?? []).map((c) => c.to)), [st?.pendingCalls]);
  const owns = st?.owns ?? [];
  const lines = st?.lines ?? [];
  const panel: LineView | null = lines.find((l) => l.id === panelId) ?? null;

  const act = async (fn: () => Promise<unknown>) => {
    setNotice(undefined);
    try {
      await fn();
      s.refresh();
    } catch (e) {
      setNotice(friendly(e).message);
    }
  };

  return (
    <>
      <PageHeader
        title="Lines"
        subtitle="Who can ask whom. People get answers, not access."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setInitialTo(undefined);
              setSheet(true);
            }}
          >
            New line
          </Button>
        }
      />
      {notice && (
        <p role="alert" className="mb-4 text-sm text-red">
          {notice}
        </p>
      )}
      {!st ? (
        <p className="text-sm text-muted">Connecting the switchboard…</p>
      ) : (
        <div className="space-y-8">
          <RequestsStrip
            requests={st.requests}
            owns={owns}
            jacks={st.jacks}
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
          />
          <section aria-labelledby="table-h">
            <h2 id="table-h" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
              The séance table
            </h2>
            <SeanceTable jacks={st.jacks} lines={lines} ringing={ringing} onOpen={(l) => setPanelId(l.id)} />
          </section>
          <section aria-labelledby="lines-h">
            <h2 id="lines-h" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
              All lines
            </h2>
            <LinesTable lines={lines} jacks={st.jacks} owns={owns} onOpen={(l) => setPanelId(l.id)} onClose={(id) => act(() => s.api.closeLine(id))} onRelease={(id) => act(() => s.api.releaseLine(id))} />
          </section>
        </div>
      )}
      <LinePanel line={panel} jacks={st?.jacks} owns={owns} onDismiss={() => setPanelId(null)} onClose={(id) => act(() => s.api.closeLine(id))} onRelease={(id) => act(() => s.api.releaseLine(id))} />
      {st && (
        <NewLineSheet
          key={`${sheet}:${initialTo ?? ""}`}
          open={sheet}
          onOpenChange={(o) => {
            setSheet(o);
            if (!o && request) window.history.replaceState(null, "", "/");
          }}
          viewer={s.viewer}
          owns={owns}
          jacks={st.jacks}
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
