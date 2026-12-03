import { forwardRef, type KeyboardEventHandler } from "react";
import { cellLabel, cellLook, statusWord, type BayCell } from "@/lib/patchbay";
import { cn } from "@/lib/utils";

export interface JackCellProps {
  cell: BayCell;
  selected: boolean;
  /** The one cell in the tab order. */
  tabStop: boolean;
  /** Dimmed to 25% by a filter. */
  dim: boolean;
  onSelect(key: string): void;
  onFocusCell(key: string): void;
  onKeyDown: KeyboardEventHandler<HTMLButtonElement>;
}

/** One intersection of the patch bay: a 40px brass jack whose core shows the line's status. */
export const JackCell = forwardRef<HTMLButtonElement, JackCellProps>(function JackCell({ cell, selected, tabStop, dim, onSelect, onFocusCell, onKeyDown }, ref) {
  const look = cellLook(cell.line?.status);
  const l = cell.line;
  return (
    <button
      ref={ref}
      type="button"
      data-testid={l ? "line-row" : "empty-jack"}
      data-cell={cell.key}
      {...(l ? { "data-line": l.id, "data-status": l.status } : {})}
      aria-label={cellLabel(cell)}
      aria-pressed={selected}
      tabIndex={tabStop ? 0 : -1}
      onClick={() => onSelect(cell.key)}
      onFocus={() => onFocusCell(cell.key)}
      onKeyDown={onKeyDown}
      style={{ opacity: dim ? 0.25 : 1, boxShadow: selected ? "inset 0 0 0 2px #F4D58D" : undefined }}
      className={cn("grid min-h-[52px] w-full cursor-pointer place-items-center rounded-[10px] border-0 p-0 hover:bg-gilt/5", selected ? "bg-gilt/10" : "bg-transparent")}
    >
      {l && (
        <>
          <span className="sr-only">{`${cell.fromName} → ${cell.toName}`}</span>
          <span className="sr-only" data-testid="status-chip" data-status={l.status}>
            {statusWord(l.status)}
          </span>
        </>
      )}
      <span aria-hidden="true" className="socket relative block h-10 w-10">
        {look.size > 0 && (
          <span
            data-core={look.kind}
            className={cn("absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-sans text-xs font-bold text-soot", look.flicker && "sp-flicker")}
            style={{
              width: look.size,
              height: look.size,
              background: look.fill ?? "transparent",
              border: look.ring ? `3px solid ${look.ring}` : undefined,
              boxShadow: look.glow ?? undefined,
              boxSizing: "border-box",
            }}
          >
            {look.mark}
          </span>
        )}
      </span>
    </button>
  );
});
