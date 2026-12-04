import { dateTime } from "./format";
import type { TicketRow } from "./types";

export type AuditFilter = "all" | "reply" | "refusal" | "sealed" | "change";
export const FILTERS: { key: AuditFilter; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "reply", label: "Replies" },
  { key: "refusal", label: "Refusals" },
  { key: "sealed", label: "Sealed" },
  { key: "change", label: "Line changes" },
];

const REPLIES = new Set(["DELIVERED", "REPEAT", "DUPLICATE", "ALREADY_KNOWN"]);
const REFUSALS = new Set(["NO_LINE", "LINE_PENDING", "NOT_ANSWERABLE", "REFUSED_FLOOR", "TOPIC_BLOCKED", "DEAD_LINE", "POSSESSED", "NOT_ANSWERING", "REJECTED_VALUE", "CLOSED", "PENDING_APPROVAL"]);
const CHANGES = new Set(["RESEALED", "SETTINGS_CHANGED", "PLUGS_PULLED"]);

export function kindOf(t: Pick<TicketRow, "decision">): Exclude<AuditFilter, "all"> | "other" {
  if (REPLIES.has(t.decision)) return "reply";
  if (t.decision === "SEALED") return "sealed";
  if (REFUSALS.has(t.decision)) return "refusal";
  if (t.decision.startsWith("LINE_") || CHANGES.has(t.decision)) return "change";
  return "other";
}

export const matches = (f: AuditFilter, t: Pick<TicketRow, "decision">): boolean => f === "all" || kindOf(t) === f;

/** "3f9a…c21e" */
export const sealOf = (h: string): string => (h.length > 9 ? `${h.slice(0, 4)}…${h.slice(-4)}` : h);

/** The hash of the entry before, from the full chain (not the filtered rows). */
export function prevHashes(tickets: readonly Pick<TicketRow, "seq" | "hash">[]): Map<number, string> {
  const bySeq = new Map(tickets.map((t) => [t.seq, t.hash]));
  return new Map(tickets.map((t) => [t.seq, bySeq.get(t.seq - 1) ?? ""]));
}

/** A cell that a spreadsheet would run as a formula is prefixed so it is read as text. */
const cell = (v: string | number | undefined): string => {
  let s = v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(tickets: readonly TicketRow[], all: readonly TicketRow[], lineName: (id: string) => string | undefined): string {
  const prev = prevHashes(all);
  const head = ["seq", "time", "via", "decision", "line", "answer", "bits", "agent", "hash", "previous hash"];
  const rows = tickets.map((t) => [t.seq, dateTime(t.at), t.source ?? "", t.decision === "CONNECT" ? "Connected" : t.decision, t.lineId ? (lineName(t.lineId) ?? t.lineId) : "", t.value ?? "", t.bits, t.agent ?? "", t.hash, prev.get(t.seq) ?? ""]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
