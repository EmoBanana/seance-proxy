"use client";
import { AuditTable, ChainBadge } from "@/components/audit/audit-table";
import { PageHeader } from "@/components/page-header";
import { nameOf } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

export default function AuditPage() {
  const s = useSeance();
  const st = s.state;
  const audit = usePoll((sig) => s.api.audit(200, sig), { key: `audit:${s.viewer ?? ""}`, enabled: !!st });
  const lineName = (id: string) => {
    const l = st?.lines.find((x) => x.id === id);
    return l ? `${nameOf(st?.jacks, l.from)} → ${nameOf(st?.jacks, l.to)}` : undefined;
  };
  const data = audit.data;
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every decision is a ticket, chained by SHA-256." actions={data ? <ChainBadge verified={data.verified} /> : undefined} />
      {!data ? <p className="text-sm text-muted">{audit.error ? "The switchboard is unreachable." : "Reading the ledger…"}</p> : <AuditTable tickets={[...data.tickets].reverse()} showEvidence={(st?.owns.length ?? 0) > 0} lineName={lineName} />}
    </>
  );
}
