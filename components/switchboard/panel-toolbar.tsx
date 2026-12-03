"use client";
import { Search } from "lucide-react";
import { COLOR, type Panel } from "@/lib/board";
import { cn } from "@/lib/utils";

export interface PanelTab {
  panel: Panel;
  lamp: "live" | "waiting" | "possessed";
}

export interface PanelToolbarProps {
  tabs: PanelTab[];
  active: string;
  onPick(key: string): void;
  query: string;
  onQuery(q: string): void;
  view: "board" | "list";
  onView(v: "board" | "list"): void;
}

/** Shown when the exchange has more than six jacks: panel tabs, "Ring for…" search and the Board/List toggle. */
export function PanelToolbar({ tabs, active, onPick, query, onQuery, view, onView }: PanelToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <div role="tablist" aria-label="Board panels" className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-nav p-1.5">
        {tabs.map(({ panel, lamp }) => {
          const on = panel.key === active;
          return (
            <button
              key={panel.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onPick(panel.key)}
              className={cn("inline-flex min-h-11 items-center gap-2.5 whitespace-nowrap rounded-xl px-4 text-sm font-semibold", on ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B]" : "text-parchment hover:bg-walnut")}
            >
              <span className="font-engraved text-[17px] font-bold tracking-[0.04em]">{panel.name}</span>
              <span className="text-xs text-muted">{panel.agents.length} jacks</span>
              <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: COLOR[lamp], boxShadow: `0 0 8px ${COLOR[lamp]}` }} />
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-ink-brown bg-nav px-3.5 text-muted">
          <Search aria-hidden className="h-4 w-4" />
          <span className="sr-only">Ring for a jack or a caller</span>
          <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Ring for…" className="h-10 w-40 border-0 bg-transparent text-sm font-medium text-parchment placeholder:text-faint" />
        </label>
        <div role="group" aria-label="View" className="inline-flex rounded-full border border-line-strong bg-nav p-[3px]">
          {(["board", "list"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)} className={cn("min-h-11 rounded-full px-4 text-[13px] font-semibold", view === v ? "bg-[#3B2716] text-gilt" : "text-body hover:text-parchment")}>
              {v === "board" ? "Board" : "List"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
