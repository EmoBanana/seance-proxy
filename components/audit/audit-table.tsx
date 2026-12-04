import { Check, TriangleAlert } from "lucide-react";
import { Arrowed } from "@/components/arrowed";
import { DecisionChip } from "@/components/decision-chip";
import { Table, Td, Th } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { prevHashes, sealOf } from "@/lib/audit";
import { dateTime, shortHash } from "@/lib/format";
import type { TicketRow } from "@/lib/types";

/** A round 72px seal: an ecto double ring when the chain verifies, red when it does not, with the check button beside it. */
export function ChainBadge({ verified, total, onRecheck, rechecked }: { verified: boolean; total?: number; onRecheck?: () => void; rechecked?: boolean }) {
  const ring = verified ? "#8BFFCB" : "#FF5A6A";
  const Icon = verified ? Check : TriangleAlert;
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div className="grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full" style={{ background: verified ? "#0F1F18" : "#2A0F13", boxShadow: `0 0 0 2px ${ring}, 0 0 0 6px #0C0A09, 0 0 0 7px ${ring}` }}>
        <span className="flex flex-col items-center gap-0.5 px-2 text-center" aria-live="polite">
          <Icon aria-hidden className="h-4 w-4" style={{ color: ring }} strokeWidth={2.2} />
          <span data-testid="chain-badge" data-verified={verified} data-tone={verified ? "teal" : "red"} className="font-engraved text-[11px] font-bold leading-[1.1] tracking-[0.06em] text-parchment">
            {verified ? "Chain verified" : "Chain broken"}
          </span>
        </span>
      </div>
      <div className="flex flex-col items-center gap-1">
        <span className="text-xs text-body">{verified ? (rechecked ? "Checked again just now" : total !== undefined ? `${total} of ${total} seals match` : "Every seal matches") : "A seal does not match"}</span>
        {onRecheck && (
          <Button variant="secondary" size="sm" className="border-ecto text-ecto hover:text-ecto" onClick={onRecheck}>
            Check the chain again
          </Button>
        )}
      </div>
    </div>
  );
}

const LEDGER_TH = "border-[#B9A98A] text-ink-brown";
const LEDGER_TD = "border-[#CDBF9F] align-top";

/** Tickets, newest first, as ledger rows. The Evidence column is for owners and Admin; it holds file, locator and a short hash, never contents. */
export function AuditTable({ tickets, showEvidence, lineName, all }: { tickets: TicketRow[]; showEvidence: boolean; lineName(id: string): string | undefined; all?: readonly TicketRow[] }) {
  if (tickets.length === 0) return <p className="m-0 text-[13px] text-ink-brown">No tickets yet.</p>;
  const prev = prevHashes(all ?? tickets);
  return (
    <Table aria-label="Tickets" className="min-w-[920px]">
      <thead>
        <tr>
          <Th className={LEDGER_TH}>No.</Th>
          <Th className={LEDGER_TH}>Time</Th>
          <Th className={LEDGER_TH}>Via</Th>
          <Th className={LEDGER_TH}>Stamp</Th>
          <Th className={LEDGER_TH}>Line</Th>
          <Th className={LEDGER_TH}>Answer</Th>
          <Th className={LEDGER_TH}>Bits</Th>
          <Th className={LEDGER_TH}>Agent</Th>
          <Th className={LEDGER_TH}>Seal</Th>
          {showEvidence && <Th className={LEDGER_TH}>Evidence</Th>}
        </tr>
      </thead>
      <tbody>
        {tickets.map((t) => {
          const before = prev.get(t.seq);
          return (
            <tr key={t.seq} data-testid="ticket-row" data-seq={t.seq}>
              <Td className={`${LEDGER_TD} font-typewriter text-xs text-ink-brown`}>{t.seq}</Td>
              <Td className={`${LEDGER_TD} whitespace-nowrap font-typewriter text-xs`}>{dateTime(t.at)}</Td>
              <Td className={`${LEDGER_TD} font-typewriter text-xs`} data-testid="via-cell">
                {t.source ?? "—"}
              </Td>
              <Td className={LEDGER_TD}>
                {t.decision === "CONNECT" ? (
                  <span data-testid="decision-chip" data-tone="muted" title="The call reached an open line." className="stamp !rotate-0 !border-2 !px-2 !py-0 !text-xs !tracking-[0.04em] text-ink-brown">
                    Connected
                  </span>
                ) : (
                  <DecisionChip small result={{ decision: t.decision, status: "ANSWERED" } as never} />
                )}
              </Td>
              <Td className={`${LEDGER_TD} text-xs font-semibold`}>{t.lineId ? <Arrowed text={lineName(t.lineId) ?? t.lineId} /> : "—"}</Td>
              <Td className={`${LEDGER_TD} font-typewriter text-xs`}>{t.value ?? "—"}</Td>
              <Td className={`${LEDGER_TD} font-typewriter text-xs`}>{t.bits}</Td>
              <Td className={`${LEDGER_TD} text-xs`}>{t.agent ?? "—"}</Td>
              <Td className={`${LEDGER_TD} font-typewriter text-xs text-ink-brown`} title={t.hash}>
                <span className="flex flex-row items-baseline gap-2 whitespace-nowrap">
                  <span>{sealOf(t.hash)}</span>
                  <span className="text-[11px]">← {before ? sealOf(before) : "genesis"}</span>
                </span>
              </Td>
              {showEvidence && (
                <Td className={`${LEDGER_TD} text-xs text-ink-brown`} data-testid="evidence-cell">
                  {t.evidence?.length ? t.evidence.map((e) => `${e.file} · ${e.locator} · ${shortHash(e.sha256)}`).join("; ") : "—"}
                </Td>
              )}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
