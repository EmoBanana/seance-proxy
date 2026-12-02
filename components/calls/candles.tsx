import type { Jack } from "@/lib/types";

/** A candle per seat: it flickers while a call to that seat is ringing, and is out otherwise. */
export function CandleRow({ jacks, ringing }: { jacks: readonly Jack[]; ringing: ReadonlySet<string> }) {
  return (
    <ul className="flex flex-wrap gap-4" aria-label="Candles">
      {jacks.map((j) => {
        const lit = ringing.has(j.id);
        return (
          <li key={j.id} className="seat flex flex-col items-center gap-1" data-testid="candle" data-seat={j.id} data-ringing={lit ? "true" : "false"}>
            <svg width="20" height="34" viewBox="-10 -26 20 34" role="img" aria-label={`${j.name} candle: ${lit ? "ringing" : "out"}`}>
              <path className="candle-flame" d="M 0 -24 C 6 -16 6 -10 0 -6 C -6 -10 -6 -16 0 -24 Z" />
              <rect x="-2.5" y="-6" width="5" height="12" rx="1" fill="#9ba1b5" />
            </svg>
            <span className="text-xs text-muted">{j.name}</span>
            {lit && <span className="text-xs text-amber">ringing</span>}
          </li>
        );
      })}
    </ul>
  );
}
