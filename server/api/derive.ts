import { PROBE_WINDOW_MS } from "../../core/probes";
import type { Line, State, TicketReason } from "../../core/types";
import { locatorOf } from "../agents/compute";
import type { SecretDecl } from "../vault/policy";

export interface Possession {
  at: number;
  reasons: TicketReason[];
  /** Calls of the same caller on this line that counted towards the alarm, and the minutes they spanned. */
  narrowing?: { count: number; minutes: number };
}

/** Why a possessed line was quarantined, from the chain and the counted calls. Never values. */
export function possessionOf(s: State, line: Line): Possession | undefined {
  if (line.status !== "POSSESSED") return undefined;
  for (let i = s.chain.length - 1; i >= 0; i--) {
    const t = s.chain[i]!;
    const p = (t.payload ?? {}) as { lineId?: unknown; from?: unknown };
    if (t.type !== "POSSESSED" || p.lineId !== line.id) continue;
    const reasons = t.reasons ? [...t.reasons] : [];
    const from = typeof p.from === "string" ? p.from : undefined;
    const times = Object.values(s.calls)
      .filter((r) => r.counted && r.lineId === line.id && r.call.from === from && r.at <= t.at && t.at - r.at <= PROBE_WINDOW_MS)
      .map((r) => r.at);
    const narrowing = times.length ? { count: times.length, minutes: Math.max(1, Math.ceil((t.at - Math.min(...times)) / 60_000)) } : undefined;
    return { at: t.at, reasons, ...(narrowing ? { narrowing } : {}) };
  }
  return { at: 0, reasons: [] };
}

export interface Narrowing {
  at: number;
  from: string;
  lineId?: string;
  bits: string;
  chargedMillibits: number;
}

/**
 * Who narrowed a secret: delivered answers (that cost bits) whose evidence names the secret's file and row, since the
 * last reseal. Matches on file and locator only; tickets never hold values.
 */
export function narrowedBy(s: State, decl: SecretDecl | undefined, key: string, bitsOf: (m: number) => string): Narrowing[] {
  if (!decl) return [];
  const locator = locatorOf(decl.match);
  let since = -1;
  for (const t of s.chain) if (t.type === "RESEALED" && (t.payload as { key?: unknown }).key === key) since = t.seq;
  const out: Narrowing[] = [];
  for (const t of s.chain) {
    if (t.seq <= since || t.type !== "DELIVERED") continue;
    const p = t.payload as { callId?: string; lineId?: string; chargedMillibits?: number };
    if (!p.chargedMillibits || !t.evidence?.some((e) => e.file === decl.file && e.locator === locator)) continue;
    const from = s.calls[p.callId ?? ""]?.call.from;
    if (!from) continue;
    out.push({ at: t.at, from, ...(p.lineId ? { lineId: p.lineId } : {}), bits: bitsOf(p.chargedMillibits), chargedMillibits: p.chargedMillibits });
  }
  return out;
}
