import { createHash } from "node:crypto";
import type { Evidence, Ticket, TicketReason } from "./types";

export const GENESIS_HASH = "0".repeat(64);

/** JSON with object keys sorted recursively; `undefined` object members are dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const s = JSON.stringify(value);
    return s === undefined ? "null" : s;
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const parts = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
  return `{${parts.join(",")}}`;
}

function hashTicket(prev: string, seq: number, type: string, payload: unknown, at: number): string {
  return createHash("sha256")
    .update(prev + canonicalJson({ seq, type, payload, at }))
    .digest("hex");
}

/** Returns a new chain with one more ticket. The input chain is not modified. */
export function appendTicket(chain: readonly Ticket[], type: string, payload: unknown, at: number): Ticket[] {
  const last = chain[chain.length - 1];
  const prev = last ? last.hash : GENESIS_HASH;
  const seq = chain.length;
  const { evidence, reasons } = mirrored(payload);
  const ticket: Ticket = {
    seq,
    type,
    payload,
    at,
    prev,
    hash: hashTicket(prev, seq, type, payload, at),
    ...(evidence ? { evidence } : {}),
    ...(reasons ? { reasons } : {}),
  };
  return [...chain, ticket];
}

/** `evidence` and `reasons` live in the payload (so the hash covers them) and are mirrored on the ticket. */
function mirrored(payload: unknown): { evidence?: Evidence[]; reasons?: TicketReason[] } {
  if (payload === null || typeof payload !== "object") return {};
  const p = payload as { evidence?: Evidence[]; reasons?: TicketReason[] };
  return {
    ...(p.evidence ? { evidence: p.evidence } : {}),
    ...(p.reasons ? { reasons: p.reasons } : {}),
  };
}

/** True when every ticket is in order and every hash matches its content. */
export function verifyChain(chain: readonly Ticket[]): boolean {
  let prev = GENESIS_HASH;
  for (let i = 0; i < chain.length; i++) {
    const t = chain[i];
    if (!t || t.seq !== i || t.prev !== prev) return false;
    if (t.hash !== hashTicket(prev, t.seq, t.type, t.payload, t.at)) return false;
    const m = mirrored(t.payload);
    if (canonicalJson(t.evidence) !== canonicalJson(m.evidence) || canonicalJson(t.reasons) !== canonicalJson(m.reasons)) return false;
    prev = t.hash;
  }
  return true;
}
