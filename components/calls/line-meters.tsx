import Link from "next/link";
import { Arrowed } from "@/components/arrowed";
import { COLOR, WORD, costBits, visualOf } from "@/lib/board";
import { nameOf, trimBits } from "@/lib/format";
import type { Jack, LineView } from "@/lib/types";

/** "Line meters": the viewer's lines with bits bars. */
export function LineMeters({ lines, jacks }: { lines: readonly LineView[]; jacks: readonly Jack[] | undefined }) {
  const shown = lines.filter((l) => l.status !== "CLOSED");
  return (
    <aside aria-labelledby="meters-title" className="flex min-w-0 flex-[1_1_300px] flex-col gap-[18px] rounded-[18px] border border-line bg-card p-6">
      <h2 id="meters-title" className="engraved m-0 text-xl tracking-[0.08em]">
        Line meters
      </h2>
      <p className="m-0 text-[13px] leading-relaxed text-muted">Each reply spends bits. When a line runs dry it hangs up, however polite the next question is.</p>
      {shown.length === 0 ? (
        <p className="m-0 text-sm text-body">No open lines to meter.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {shown.map((l) => {
            const v = visualOf(l.status)!;
            const color = COLOR[v];
            const route = `${nameOf(jacks, l.from)} → ${nameOf(jacks, l.to)}`;
            const pct = l.budgetMillibits > 0 ? Math.min(100, (l.bitsLeftMillibits / l.budgetMillibits) * 100) : 0;
            const note = v === "live" ? `Live · ${costBits(l.allowedAnswers.length).toFixed(2)} bits per reply${l.askFirst ? " · owner approves each" : ""}` : v === "waiting" ? "Requested · not open yet" : v === "possessed" ? "Possessed · in the crypt" : `${WORD[v][0]!.toUpperCase()}${WORD[v].slice(1)} · out of bits until Monday`;
            return (
              <li key={l.id} data-testid="line-meter" className="flex flex-col gap-1.5">
                <span className="flex justify-between gap-2.5 text-sm">
                  <span className="font-semibold text-parchment">
                    <Arrowed text={route} />
                  </span>
                  <span className="font-typewriter" style={{ color: v === "possessed" ? "#FF8A95" : v === "dead" ? "#D8CCB2" : color }}>
                    {trimBits(l.bitsLeft)} / {trimBits(l.budgetBits)}
                  </span>
                </span>
                <span role="meter" aria-label={`Bits left on ${route}`} aria-valuemin={0} aria-valuemax={l.budgetMillibits} aria-valuenow={Math.min(l.bitsLeftMillibits, l.budgetMillibits)} aria-valuetext={`${trimBits(l.bitsLeft)} of ${trimBits(l.budgetBits)} bits`} className="relative block h-2.5 overflow-hidden rounded-[5px] border border-line-strong bg-soot">
                  <span className="absolute inset-y-0 left-0 rounded-[5px]" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 10px ${color}` }} />
                </span>
                <span className="text-xs text-muted">{note}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-col gap-2 rounded-xl border border-line bg-row p-4">
        <h3 className="m-0 font-engraved text-[15px] font-bold tracking-[0.12em] text-gilt">Owner receipts</h3>
        <p className="m-0 text-[13px] leading-relaxed text-body">Every jack's owner gets a receipt per reply: who asked, which stamp went out and what it cost. Refusals cost nothing and still leave a receipt.</p>
        <Link href="/audit" className="inline-flex min-h-11 items-center text-sm font-semibold">
          Open the ledger
        </Link>
      </div>
    </aside>
  );
}
