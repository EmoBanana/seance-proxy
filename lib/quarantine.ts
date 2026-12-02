import { rm, secretNoun } from "./format";
import type { CallResult, LineView, SecretView } from "./types";

export interface Reason {
  code: "FLOOR" | "PROBE";
  text: string;
}

/** The reasons a line was quarantined, in words. The floor sentence needs the owner's secrets (the server only sends those to owners). */
export function reasonsFor(line: Pick<LineView, "id" | "possession">, secrets: readonly SecretView[]): Reason[] {
  const p = line.possession;
  if (!p) return [];
  const out: Reason[] = [];
  for (const code of p.reasons) {
    if (code === "PROBE") {
      out.push({ code, text: p.narrowing ? `${p.narrowing.count} narrowing questions in ${p.narrowing.minutes} ${p.narrowing.minutes === 1 ? "minute" : "minutes"}` : "Several narrowing questions in a short time" });
    } else {
      const s = secrets.find((x) => x.narrowedBy.some((n) => n.lineId === line.id));
      out.push({ code, text: s ? `any answer would pin the ${secretNoun(s.label)} tighter than ${rm(s.floor)}` : "any answer would pin a secret tighter than its floor" });
    }
  }
  return out;
}

/** The juror's note for a line: the latest suspicious verdict on a call to it. */
export function jurorNote(lineId: string, results: readonly CallResult[]): string | undefined {
  const hits = results.filter((r) => r.lineId === lineId && r.juror?.verdict === "SUSPICIOUS").sort((a, b) => b.updatedAt - a.updatedAt);
  return hits[0]?.juror?.reason;
}
