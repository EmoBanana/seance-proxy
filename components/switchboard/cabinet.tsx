"use client";
import type { ReactNode } from "react";
import { COLOR, type Panel, type Visual } from "@/lib/board";
import { cn } from "@/lib/utils";

export type BoardView = "cords" | "grid";

export interface PanelTab {
  panel: Panel;
  lamp: "live" | "waiting" | "possessed";
}

export interface CabinetProps {
  /** "Board No. 1" or "Panel · Engineering". */
  title: string;
  counts: Record<Visual, number>;
  view: BoardView;
  onView(v: BoardView): void;
  /** Panel tabs, shown above six jacks. */
  tabs?: PanelTab[];
  activePanel?: string;
  onPanel?(key: string): void;
  children: ReactNode;
}

const LEGEND: { v: Visual; label: string; path: ReactNode }[] = [
  { v: "live", label: "Live", path: <path d="M2 6 H32" fill="none" stroke="#8BFFCB" strokeWidth="4" strokeLinecap="round" /> },
  { v: "waiting", label: "Waiting", path: <path d="M2 6 H32" fill="none" stroke="#FFB547" strokeWidth="4" strokeDasharray="6 5" /> },
  { v: "possessed", label: "Possessed", path: <path d="M2 6 Q 7 1, 12 6 T 22 6 T 32 6" fill="none" stroke="#FF5A6A" strokeWidth="3" strokeLinecap="round" /> },
  { v: "dead", label: "Dead", path: <path d="M2 6 H32" fill="none" stroke="#6B6F7A" strokeWidth="3" strokeLinecap="round" /> },
];

/** The walnut cabinet: the plate, the cord legend with counts, the Cords | Grid toggle, and the view itself. */
export function Cabinet({ title, counts, view, onView, tabs, activePanel, onPanel, children }: CabinetProps) {
  return (
    <section aria-labelledby="board-title" className="walnut flex min-w-0 flex-[999_1_640px] flex-col gap-2.5 rounded-2xl px-3.5 pb-3.5 pt-3 shadow-[inset_0_1px_0_rgba(244,213,141,.14),0_40px_80px_rgba(0,0,0,.55),0_0_90px_rgba(139,255,203,.05)]">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h2 id="board-title" className="plate">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-x-[18px] gap-y-1.5">
          <ul aria-label="Cord legend" className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-body">
            {LEGEND.map((l) => (
              <li key={l.v} data-legend={l.v} className="flex items-center gap-[7px]">
                <svg aria-hidden="true" width="24" height="12" viewBox="0 0 34 12" preserveAspectRatio="none">
                  {l.path}
                </svg>
                {l.label} · {counts[l.v]}
              </li>
            ))}
          </ul>
          <div role="group" aria-label="Board view" className="inline-flex rounded-full border border-line-strong bg-nav p-[3px]">
            {(["cords", "grid"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)} className={cn("min-h-7 rounded-full px-3 text-xs font-semibold", view === v ? "bg-[#3B2716] text-gilt" : "text-body hover:text-parchment")}>
                {v === "cords" ? "Cords" : "Grid"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {tabs && tabs.length > 1 && (
        <div role="tablist" aria-label="Board panels" className="flex flex-wrap gap-1.5 self-start rounded-2xl border border-line bg-nav p-1.5">
          {tabs.map(({ panel, lamp }) => {
            const on = panel.key === activePanel;
            return (
              <button key={panel.key} type="button" role="tab" aria-selected={on} onClick={() => onPanel?.(panel.key)} className={cn("inline-flex min-h-8 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold", on ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B]" : "text-parchment hover:bg-walnut")}>
                <span className="font-engraved text-[15px] font-bold tracking-[0.04em]">{panel.name}</span>
                <span className="text-xs text-muted">{panel.agents.length} jacks</span>
                <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: COLOR[lamp], boxShadow: `0 0 8px ${COLOR[lamp]}` }} />
              </button>
            );
          })}
        </div>
      )}
      {children}
    </section>
  );
}
