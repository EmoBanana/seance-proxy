"use client";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { cellKey, firstPos, matchesFilter, moveFocus, type Bay, type Filter } from "@/lib/patchbay";
import { cn } from "@/lib/utils";
import { BayLamp } from "./bay-lamp";
import { JackCell } from "./jack-cell";

export interface PatchBayProps {
  /** The bay after the search. */
  bay: Bay;
  selected: string | undefined;
  filter: Filter;
  onSelect(key: string): void;
  onWhitelist(): void;
}

const NAVIGATION = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);
const GILT = "border-gilt";
const EDGE = "border-brass-edge";

const LEGEND = [
  { label: "Live", dot: <span className="block h-3 w-3 rounded-full bg-ecto shadow-[0_0_8px_#8BFFCB]" /> },
  { label: "Waiting", dot: <span className="block box-border h-3 w-3 rounded-full" style={{ border: "3px solid #FFB547" }} /> },
  { label: "Possessed", dot: <span className="grid h-[13px] w-[13px] place-items-center rounded-full bg-possessed text-[10px] font-bold leading-none text-soot">×</span> },
  { label: "Dead", dot: <span className="block h-[9px] w-[9px] rounded-full bg-dead" /> },
];

/** The walnut cabinet: a plate, a legend and the grid of brass jacks. Columns answer, rows ask, each cell is one line. */
export function PatchBay({ bay, selected, filter, onSelect, onWhitelist }: PatchBayProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const [tab, setTab] = useState<string>();
  const cols = bay.columns.length;
  const dense = bay.crowded;
  const selCell = selected ? bay.cells.flat().find((c) => c?.key === selected) : undefined;
  const selRow = selCell?.from;
  const selCol = selCell?.to;

  // the one tab stop: the cell last focused, else the selected cell, else the first one
  const positions = new Map<string, { r: number; c: number }>();
  bay.cells.forEach((row, r) => row.forEach((c, i) => c && positions.set(c.key, { r, c: i })));
  const first = firstPos(bay.cells);
  const firstKey = first ? bay.cells[first.r]![first.c]!.key : undefined;
  const stop = [tab, selected].find((k) => k && positions.has(k)) ?? firstKey;

  const onKey = (key: string) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!NAVIGATION.has(e.key)) return;
    e.preventDefault();
    const at = positions.get(key);
    if (!at) return;
    const to = moveFocus(at, e.key, bay.cells);
    const target = bay.cells[to.r]?.[to.c];
    if (target) {
      setTab(target.key);
      refs.current.get(target.key)?.focus();
    }
  };

  const rowW = dense ? 132 : 150;
  const colMin = 88;
  const plusW = dense ? 92 : 112;
  const template = `${rowW}px repeat(${cols}, minmax(${colMin}px, 1fr)) ${plusW}px`;
  const minWidth = rowW + cols * colMin + plusW + (cols + 1) * 6 + 28;
  const headTop = bay.groups ? 34 : 0;

  return (
    <section aria-labelledby="bay-title" className="walnut flex min-w-0 flex-col gap-3.5 rounded-[20px] px-5 pb-5 pt-[18px] shadow-[inset_0_1px_0_rgba(244,213,141,.14),0_30px_60px_rgba(0,0,0,.5)]">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5">
        <h2 id="bay-title" className="plate">
          The patch bay
        </h2>
        <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px] text-body">
          {LEGEND.map((l) => (
            <li key={l.label} className="flex items-center gap-[7px]">
              <span aria-hidden="true" className="inline-flex w-[13px] justify-center">
                {l.dot}
              </span>
              {l.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="max-h-[70vh] overflow-auto rounded-[14px] bg-board shadow-[inset_0_0_0_1px_#4A3121,inset_0_14px_30px_rgba(0,0,0,.55)]">
        <div role="group" aria-label="The patch bay" data-testid="bay-grid" className="grid items-stretch gap-1.5 p-3.5" style={{ gridTemplateColumns: template, minWidth }}>
          {bay.groups && (
            <>
              <span aria-hidden="true" className="sticky left-0 top-0 z-[5] bg-board" style={{ height: 28 }} />
              {bay.groups.map((g) => (
                <span key={g.name} data-testid="bay-group" className="sticky top-0 z-[4] flex h-7 items-center justify-center rounded-md border border-line-strong bg-board font-engraved text-[13px] font-bold tracking-[0.14em] text-brass" style={{ gridColumn: `span ${g.span}` }}>
                  {g.name}
                </span>
              ))}
              <span aria-hidden="true" className="sticky top-0 z-[4] bg-board" style={{ height: 28 }} />
            </>
          )}

          <span className="sticky left-0 z-[6] flex items-end bg-board px-1.5 pb-2.5 font-engraved text-xs font-bold tracking-[0.14em] text-muted" style={{ top: headTop }}>
            Callers · agents
          </span>
          {bay.columns.map((c) => (
            <span key={c.id} data-testid="bay-column" data-jack={c.id} className={cn("sticky z-[4] flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border bg-card px-1.5 py-2 text-center", c.id === selCol ? GILT : EDGE)} style={{ top: headTop }}>
              <span className="flex max-w-full items-center gap-1.5">
                <BayLamp lamp={c.lamp} ringing={c.ringing} />
                <span className={cn("min-w-0 font-engraved font-bold leading-tight text-gilt", dense ? "text-xs tracking-normal" : "text-base tracking-[0.04em]")}>{c.name}</span>
              </span>
              <span className="text-[11px] text-muted">{c.kind}</span>
            </span>
          ))}
          <Link href="/agents/new" className="sticky z-[4] flex min-h-11 items-center justify-center rounded-lg border border-dashed border-brass bg-board px-2 text-center text-[13px] font-semibold text-gilt no-underline hover:bg-walnut" style={{ top: headTop }}>
            + Plug in
          </Link>

          {bay.rows.map((r, ri) => (
            <RowLine key={r.id}>
              <span data-testid="bay-row" data-jack={r.id} className={cn("sticky left-0 z-[3] box-border flex min-h-[52px] items-center gap-2.5 rounded-lg border bg-card px-3 py-2", r.id === selRow ? GILT : EDGE)}>
                <BayLamp lamp={r.lamp} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="break-words font-engraved text-[17px] font-bold leading-tight tracking-[0.04em] text-gilt">{r.name}</span>
                  <span className="text-[11px] text-muted">{r.sub}</span>
                </span>
              </span>
              {bay.cells[ri]!.map((cell, ci) =>
                cell ? (
                  <JackCell
                    key={cell.key}
                    ref={(el) => {
                      if (el) refs.current.set(cell.key, el);
                      else refs.current.delete(cell.key);
                    }}
                    cell={cell}
                    selected={cell.key === selected}
                    tabStop={cell.key === stop}
                    dim={!matchesFilter(filter, cell.line)}
                    onSelect={onSelect}
                    onFocusCell={setTab}
                    onKeyDown={onKey(cell.key)}
                  />
                ) : (
                  <span key={cellKey(r.id, bay.columns[ci]!.id)} aria-hidden="true" />
                ),
              )}
              <span aria-hidden="true" />
            </RowLine>
          ))}

          <button type="button" onClick={onWhitelist} className="sticky left-0 z-[3] min-h-11 rounded-lg border border-dashed border-brass bg-board px-2 text-[13px] font-semibold text-gilt hover:bg-walnut">
            + Whitelist a caller
          </button>
        </div>
        {bay.columns.length === 0 && <p className="m-0 px-4 pb-4 text-sm text-body">Nobody answers to that name.</p>}
      </div>
    </section>
  );
}

/** A row's cells are direct children of the grid; this keeps the markup readable. */
const RowLine = ({ children }: { children: React.ReactNode }) => <>{children}</>;
