"use client";
import { Arrowed } from "@/components/arrowed";
import { BayLamp } from "@/components/patchbay/bay-lamp";
import { StatusChip } from "@/components/status-chip";
import { visualOf } from "@/lib/board";
import { nameOf, trimBits } from "@/lib/format";
import { cellKey } from "@/lib/patchbay";
import type { Jack, LineView } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface WhitelistProps {
  agent: Jack | undefined;
  /** One line per caller, already in the order to show. */
  rows: readonly LineView[];
  jacks: readonly Jack[];
  selectedKey: string | undefined;
  onSelect(key: string): void;
  onWhitelist(): void;
}

const lampOf = (l: LineView) => {
  const v = visualOf(l.status);
  return v === "live" ? "live" : v === "waiting" ? "waiting" : v === "possessed" ? "possessed" : "none";
};
const METER = { OPEN: "#8BFFCB", REQUESTED: "#FFB547", POSSESSED: "#FF5A6A", DEAD: "#6B6F7A", CLOSED: "#6B6F7A" } as const;

/** "Who may ring FinOps": every caller with a line to the focused agent. Each row is the one `line-row` of its line. */
export function Whitelist({ agent, rows, jacks, selectedKey, onSelect, onWhitelist }: WhitelistProps) {
  const name = agent?.name ?? "the agent";
  return (
    <section aria-labelledby="whitelist-title" className="flex min-w-0 flex-[2_1_300px] flex-col gap-3.5 rounded-[18px] border border-line bg-card p-6">
      <span className="eyebrow !text-sm !tracking-[0.18em]">Whitelist</span>
      <h2 id="whitelist-title" className="m-0 font-engraved text-[22px] font-bold tracking-[0.06em] text-gilt [overflow-wrap:anywhere]">
        Who may ring {name}
      </h2>
      {rows.length === 0 && <p className="m-0 text-sm text-body">No one may ring {name} yet.</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((l) => {
          const key = cellKey(l.from, l.to);
          const on = key === selectedKey;
          const pct = l.budgetMillibits > 0 ? Math.max(0, Math.min(100, (l.bitsLeftMillibits / l.budgetMillibits) * 100)) : 0;
          const text = `${trimBits(l.bitsLeft)} of ${trimBits(l.budgetBits)}`;
          return (
            <li key={l.id}>
              <button
                type="button"
                data-testid="line-row"
                data-line={l.id}
                data-status={l.status}
                aria-pressed={on}
                onClick={() => onSelect(key)}
                style={{ boxShadow: on ? "inset 0 0 0 2px #F4D58D" : undefined }}
                className={cn("flex min-h-[52px] w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-line px-3 py-2 text-left hover:bg-walnut", on ? "bg-walnut" : "bg-[#1F140D]")}
              >
                <BayLamp lamp={lampOf(l)} className="!h-2.5 !w-2.5" />
                <span className="min-w-0 flex-1 basis-24 text-[15px] font-semibold text-parchment">
                  <Arrowed text={`${nameOf(jacks, l.from)} → ${nameOf(jacks, l.to)}`} />
                </span>
                <StatusChip status={l.status} />
                <span className="flex w-[92px] flex-col gap-[3px] text-right text-[11px] text-muted">
                  <span>{text}</span>
                  <span role="meter" aria-label={`Bits left on ${nameOf(jacks, l.from)} to ${nameOf(jacks, l.to)}`} aria-valuemin={0} aria-valuemax={l.budgetMillibits} aria-valuenow={Math.min(l.bitsLeftMillibits, l.budgetMillibits)} aria-valuetext={`${text} bits`} className="block h-[5px] overflow-hidden rounded-[3px] bg-[#3B2716]">
                    <span className="block h-full rounded-[3px]" style={{ width: `${pct}%`, background: METER[l.status] }} />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onWhitelist} className="flex min-h-[46px] items-center justify-center rounded-[10px] border border-dashed border-brass-edge text-sm font-semibold text-gilt hover:bg-walnut">
        + Whitelist a caller
      </button>
    </section>
  );
}
