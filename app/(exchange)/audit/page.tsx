"use client";
import { Download } from "lucide-react";
import { useState } from "react";
import { AuditTable, ChainBadge } from "@/components/audit/audit-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { FILTERS, matches, toCsv, type AuditFilter } from "@/lib/audit";
import { nameOf } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";
import { cn } from "@/lib/utils";

export default function AuditPage() {
  const s = useSeance();
  const st = s.state;
  const audit = usePoll((sig) => s.api.audit(200, sig), { key: `audit:${s.viewer ?? ""}`, enabled: !!st });
  const [filter, setFilter] = useState<AuditFilter>("all");
  const [checks, setChecks] = useState(0);
  const lineName = (id: string) => {
    const l = st?.lines.find((x) => x.id === id);
    return l ? `${nameOf(st?.jacks, l.from)} → ${nameOf(st?.jacks, l.to)}` : undefined;
  };
  const data = audit.data;
  const all = data?.tickets ?? [];
  const rows = [...all].reverse().filter((t) => matches(filter, t));
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows, all, lineName)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "seance-proxy-audit-log.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <PageHeader
        eyebrow="Audit log · the ledger"
        title="Every word, written down"
        intro="Each entry carries the seal of the one before it, so nobody can quietly tear out a page. Refusals are written down too, at no cost to the caller."
        actions={
          data ? (
            <ChainBadge
              verified={data.verified}
              total={data.total}
              rechecked={checks > 0}
              onRecheck={() => {
                setChecks((n) => n + 1);
                audit.refresh();
              }}
            />
          ) : undefined
        }
      />
      {!data ? (
        <p className="m-0 text-sm text-body">{audit.error ? "The switchboard is unreachable." : "Reading the ledger…"}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
            <div role="group" aria-label="Show entries" className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className={cn("min-h-11 rounded-full border px-4 text-sm font-semibold", filter === f.key ? "border-gilt bg-[#3B2716] text-gilt" : "border-ink-brown bg-card text-body hover:text-parchment")}>
                  {f.label}
                </button>
              ))}
            </div>
            <Button variant="secondary" onClick={exportCsv}>
              <Download aria-hidden className="h-4 w-4" />
              Export as CSV
            </Button>
          </div>
          <section aria-labelledby="page-title" className="relative rounded-md bg-parchment py-[30px] pl-[74px] pr-[30px] text-ink shadow-[0_30px_60px_rgba(0,0,0,.55),inset_0_0_60px_rgba(90,62,40,.18)] max-[600px]:pl-12 max-[600px]:pr-4">
            <span aria-hidden="true" className="absolute inset-y-0 left-[52px] w-0.5 bg-[#C1352D] opacity-55 max-[600px]:left-8" />
            <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1.5 border-b-2 border-ink pb-3.5">
              <h2 id="page-title" className="m-0 font-display text-[28px] font-normal text-ink">
                Today's page
              </h2>
              <span className="font-engraved text-[15px] font-bold tracking-[0.14em] text-ink-brown">{rows.length === all.length ? `${all.length} entries · ${all.length} seals` : `${rows.length} of ${all.length} entries`}</span>
            </div>
            <AuditTable tickets={rows} all={all} showEvidence={(st?.owns.length ?? 0) > 0} lineName={lineName} />
            <p className="mb-0 mt-[18px] text-[13px] leading-relaxed text-ink-brown">Owners see the question text for their own jacks only. Callers see their own slips. Nobody sees a vault's figures here, because no figure ever leaves a vault.</p>
          </section>
        </>
      )}
    </>
  );
}
