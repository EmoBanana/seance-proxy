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
    <section aria-labelledby="whitelist-title" className="flex min-w-0 flex-col gap-2.5 rounded-[14px] border border-line bg-card px-4 py-3.5">
      <span className="eyebrow">Whitelist</span>
      <h2 id="whitelist-title" className="m-0 font-engraved text-base font-bold tracking-[0.06em] text-gilt [overflow-wrap:anywhere]">
        Who may ring {name}
      </h2>
      {rows.length === 0 && <p className="m-0 text-[13px] text-body">No one may ring {name} yet.</p>}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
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
                className={cn("relative flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-[9px] border border-line px-2.5 pb-2 pt-[5px] text-left hover:bg-walnut", on ? "bg-walnut" : "bg-[#1F140D]")}
              >
                <BayLamp lamp={lampOf(l)} className="!h-2.5 !w-2.5 shrink-0" />
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-parchment">
                  <Arrowed text={`${nameOf(jacks, l.from)} → ${nameOf(jacks, l.to)}`} />
                </span>
                <StatusChip status={l.status} className="!px-[7px] !py-0 !text-[11px] min-h-5" />
                <span className="whitespace-nowrap text-[11px] text-muted">{text}</span>
                <span role="meter" aria-label={`Bits left on ${nameOf(jacks, l.from)} to ${nameOf(jacks, l.to)}`} aria-valuemin={0} aria-valuemax={l.budgetMillibits} aria-valuenow={Math.min(l.bitsLeftMillibits, l.budgetMillibits)} aria-valuetext={`${text} bits`} className="absolute inset-x-2.5 bottom-1 block h-0.5 overflow-hidden rounded-sm bg-[#3B2716]">
                  <span className="block h-full" style={{ width: `${pct}%`, background: METER[l.status] }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onWhitelist} className="flex min-h-[34px] items-center justify-center rounded-[9px] border border-dashed border-brass-edge text-[13px] font-semibold text-gilt hover:bg-walnut">
        + Whitelist a caller
      </button>
    </section>
  );
}
