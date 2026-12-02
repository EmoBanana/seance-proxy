import { Arrow, Arrowed } from "@/components/arrowed";
import { DecisionChip } from "@/components/decision-chip";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { dateTime, shortHash } from "@/lib/format";
import type { TicketRow } from "@/lib/types";

export function ChainBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <Badge tone="teal" data-testid="chain-badge">
      Chain verified
    </Badge>
  ) : (
    <Badge tone="red" data-testid="chain-badge">
      Chain broken
    </Badge>
  );
}

/** Tickets, newest first. The Evidence column is for owners and Admin; it holds file, locator and a short hash, never contents. */
export function AuditTable({ tickets, showEvidence, lineName }: { tickets: TicketRow[]; showEvidence: boolean; lineName(id: string): string | undefined }) {
  if (tickets.length === 0) return <p className="text-sm text-muted">No tickets yet.</p>;
  return (
    <Table aria-label="Tickets">
      <thead>
        <tr>
          <Th>#</Th>
          <Th>Time</Th>
          <Th>Decision</Th>
          <Th>Line</Th>
          <Th>Answer</Th>
          <Th>Bits</Th>
          <Th>Agent</Th>
          <Th>Hash</Th>
          {showEvidence && <Th>Evidence</Th>}
        </tr>
      </thead>
      <tbody>
        {tickets.map((t) => (
          <tr key={t.seq} data-testid="ticket-row" data-seq={t.seq}>
            <Td className="font-mono text-xs text-muted">{t.seq}</Td>
            <Td className="whitespace-nowrap text-xs text-muted">{dateTime(t.at)}</Td>
            <Td>
              {t.decision === "CONNECT" ? (
                <Badge tone="muted" data-testid="decision-chip" title="The call reached an open line.">
                  Connected
                </Badge>
              ) : (
                <DecisionChip result={{ decision: t.decision, status: "ANSWERED" } as never} />
              )}
            </Td>
            <Td className="text-xs text-muted">{t.lineId ? <Arrowed text={lineName(t.lineId) ?? t.lineId} /> : "—"}</Td>
            <Td className="font-mono text-xs">{t.value ?? "—"}</Td>
            <Td className="text-xs">{t.bits}</Td>
            <Td className="text-xs">{t.agent ?? "—"}</Td>
            <Td className="font-mono text-xs text-muted" title={t.hash}>
              {shortHash(t.hash)}
            </Td>
            {showEvidence && (
              <Td className="text-xs text-muted" data-testid="evidence-cell">
                {t.evidence?.length ? t.evidence.map((e) => `${e.file} · ${e.locator} · ${shortHash(e.sha256)}`).join("; ") : "—"}
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
