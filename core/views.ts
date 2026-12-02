import { displayBits } from "./bits";
import { isOwnerOf } from "./state";
import type { Evidence, State, Ticket, TicketReason } from "./types";

export const ADMIN = "admin";

/** What a viewer may see of a ticket. `evidence` is present only for the target, its owners and admin. */
export interface TicketView {
  seq: number;
  at: number;
  type: string;
  decision: string;
  from?: string;
  to?: string;
  topic?: string;
  value?: string;
  chargedMillibits: number;
  bits: string;
  reasons?: TicketReason[];
  evidence?: Evidence[];
}

type Payload = {
  decision?: unknown;
  from?: unknown;
  to?: unknown;
  topic?: unknown;
  value?: unknown;
  chargedMillibits?: unknown;
  callId?: unknown;
  lineId?: unknown;
  key?: unknown;
};

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** The jack the ticket is about, found from the ticket or, failing that, its line, call or secret. */
function targetOf(ticket: Ticket, state: State): string | undefined {
  const p = (ticket.payload ?? {}) as Payload;
  return (
    str(p.to) ??
    state.lines[str(p.lineId) ?? ""]?.to ??
    state.calls[str(p.callId) ?? ""]?.call.to ??
    state.secrets[str(p.key) ?? ""]?.owner
  );
}

export function ticketForViewer(ticket: Ticket, viewer: string, state: State): TicketView {
  const p = (ticket.payload ?? {}) as Payload;
  const target = targetOf(ticket, state);
  const mayReadEvidence = viewer === ADMIN || (target !== undefined && isOwnerOf(state, target, viewer));
  const charged = typeof p.chargedMillibits === "number" ? p.chargedMillibits : 0;
  const from = str(p.from);
  const to = str(p.to);
  const topic = str(p.topic);
  const value = str(p.value);
  return {
    seq: ticket.seq,
    at: ticket.at,
    type: ticket.type,
    decision: str(p.decision) ?? ticket.type,
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(topic !== undefined ? { topic } : {}),
    ...(value !== undefined ? { value } : {}),
    chargedMillibits: charged,
    bits: displayBits(charged),
    ...(ticket.reasons ? { reasons: [...ticket.reasons] } : {}),
    ...(mayReadEvidence && ticket.evidence ? { evidence: ticket.evidence.map((e) => ({ ...e })) } : {}),
  };
}
