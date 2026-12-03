import { Arrowed } from "@/components/arrowed";
import { COLOR, visualOf } from "@/lib/board";
import { nameOf, trimBits } from "@/lib/format";
import type { Jack, LineView } from "@/lib/types";

/** "Line meters": the viewer's lines with bits bars. */
export function LineMeters({ lines, jacks }: { lines: readonly LineView[]; jacks: readonly Jack[] | undefined }) {
  const shown = lines.filter((l) => l.status !== "CLOSED");
  return (
    <aside aria-labelledby="meters-title" className="flex w-[300px] max-w-full min-w-0 flex-[0_1_300px] flex-col gap-3 rounded-[14px] border border-line bg-card px-4 py-3.5">
      <h2 id="meters-title" className="engraved m-0 text-base tracking-[0.08em]">
        Line meters
      </h2>
      {shown.length === 0 ? (
        <p className="m-0 text-[13px] text-body">No open lines to meter.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {shown.map((l) => {
            const v = visualOf(l.status)!;
            const color = COLOR[v];
            const route = `${nameOf(jacks, l.from)} → ${nameOf(jacks, l.to)}`;
            const pct = l.budgetMillibits > 0 ? Math.min(100, (l.bitsLeftMillibits / l.budgetMillibits) * 100) : 0;
            return (
              <li key={l.id} data-testid="line-meter" className="flex flex-col gap-1">
                <span className="flex justify-between gap-2.5 text-xs">
                  <span className="font-semibold text-parchment">
                    <Arrowed text={route} />
                  </span>
                  <span className="font-typewriter" style={{ color: v === "possessed" ? "#FF8A95" : v === "dead" ? "#D8CCB2" : color }}>
                    {trimBits(l.bitsLeft)} / {trimBits(l.budgetBits)}
                  </span>
                </span>
                <span role="meter" aria-label={`Bits left on ${route}`} aria-valuemin={0} aria-valuemax={l.budgetMillibits} aria-valuenow={Math.min(l.bitsLeftMillibits, l.budgetMillibits)} aria-valuetext={`${trimBits(l.bitsLeft)} of ${trimBits(l.budgetBits)} bits`} className="relative block h-2 overflow-hidden rounded-[4px] border border-line-strong bg-soot">
                  <span className="absolute inset-y-0 left-0 rounded-[5px]" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 10px ${color}` }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
