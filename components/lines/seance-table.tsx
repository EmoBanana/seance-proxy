"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { initials, nameOf, slash, trimBits } from "@/lib/format";
import { parallelIndex, seatPositions, TABLE, threadPath } from "@/lib/table-geometry";
import type { Jack, LineView } from "@/lib/types";

export const GLITCH_MS = 2000;

const reduced = (): boolean => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export interface SeanceTableProps {
  jacks: readonly Jack[];
  lines: readonly LineView[];
  /** Jacks with a call ringing. */
  ringing: ReadonlySet<string>;
  onOpen(line: LineView): void;
}

/** The round table: a seat per person and team, a thread per line. Seats and threads are named, and threads work with the keyboard. */
export function SeanceTable({ jacks, lines, ringing, onOpen }: SeanceTableProps) {
  const seats = useMemo(() => seatPositions(jacks.length), [jacks.length]);
  const at = useMemo(() => new Map(jacks.map((j, i) => [j.id, seats[i]!])), [jacks, seats]);
  const [hover, setHover] = useState<string | null>(null);
  const [glitching, setGlitching] = useState<ReadonlySet<string>>(new Set());
  const prev = useRef<Map<string, string> | null>(null);

  // A line that turns possessed glitches red for a moment and then leaves the table (it is in Quarantine).
  useEffect(() => {
    const before = prev.current;
    prev.current = new Map(lines.map((l) => [l.id, l.status]));
    if (!before || reduced()) return;
    const fresh = lines.filter((l) => l.status === "POSSESSED" && before.has(l.id) && before.get(l.id) !== "POSSESSED").map((l) => l.id);
    if (fresh.length === 0) return;
    setGlitching((g) => new Set([...g, ...fresh]));
    const t = setTimeout(() => setGlitching((g) => new Set([...g].filter((id) => !fresh.includes(id)))), GLITCH_MS);
    return () => clearTimeout(t);
  }, [lines]);

  const drawn = lines.filter((l) => l.status === "OPEN" || l.status === "REQUESTED" || l.status === "DEAD" || (l.status === "POSSESSED" && glitching.has(l.id)));
  const rank = new Map<string, number>();
  const threads = drawn.flatMap((l) => {
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b) return [];
    const pair = [l.from, l.to].sort().join("|");
    const r = rank.get(pair) ?? 0;
    rank.set(pair, r + 1);
    return [{ line: l, ...threadPath(a, b, parallelIndex(r), l.status === "DEAD") }];
  });
  const hovered = threads.find((t) => t.line.id === hover);

  return (
    <div className="relative mx-auto w-full max-w-3xl rounded-xl border border-line bg-bg">
      <svg viewBox={`0 0 ${TABLE.w} ${TABLE.h}`} role="group" aria-label="The séance table" className="h-auto w-full">
        <ellipse cx={TABLE.cx} cy={TABLE.cy} rx={TABLE.rx - 40} ry={TABLE.ry - 30} fill="#14161c" stroke="#262a35" strokeWidth="2" />
        {threads.map(({ line, d }) => {
          const from = nameOf(jacks, line.from);
          const to = nameOf(jacks, line.to);
          const kind = line.status === "OPEN" ? "Open line" : line.status === "REQUESTED" ? "Requested line" : line.status === "DEAD" ? "Dead line" : "Possessed line";
          const label = `${kind}, ${from} to ${to}, ${trimBits(line.bitsLeft)} of ${trimBits(line.budgetBits)} bits left`;
          const cls = line.status === "OPEN" ? "thread-open" : line.status === "REQUESTED" ? "thread-requested" : line.status === "DEAD" ? "thread-dead" : "thread-possessed";
          const show = () => setHover(line.id);
          const hide = () => setHover((h) => (h === line.id ? null : h));
          return (
            <g
              key={line.id}
              role="button"
              tabIndex={0}
              aria-label={label}
              data-testid="thread"
              data-line={line.id}
              data-status={line.status}
              aria-describedby={hover === line.id ? "thread-tip" : undefined}
              className="cursor-pointer"
              onClick={() => onOpen(line)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(line);
                }
              }}
              onMouseEnter={show}
              onMouseLeave={hide}
              onFocus={show}
              onBlur={hide}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth="18" />
              <path d={d} fill="none" strokeWidth="2.5" strokeLinecap="round" className={cls} />
            </g>
          );
        })}
        {jacks.map((j, i) => {
          const p = seats[i]!;
          const lit = ringing.has(j.id);
          const open = lines.filter((l) => l.status === "OPEN" && (l.from === j.id || l.to === j.id)).length;
          const label = `${j.name}, ${j.kind}, ${open} open ${open === 1 ? "line" : "lines"}${lit ? ", ringing" : ""}`;
          return (
            <g key={j.id} className="seat" data-testid="seat" data-seat={j.id} data-ringing={lit ? "true" : "false"} role="img" aria-label={label} transform={`translate(${p.x} ${p.y})`}>
              <circle r="30" fill="#1b1e26" stroke={lit ? "#f5b84b" : "#262a35"} strokeWidth={lit ? 3 : 2} />
              <text y="5" textAnchor="middle" fontSize="15" fontWeight="600" fill="#e7e9f0">
                {initials(j.name)}
              </text>
              <text y="50" textAnchor="middle" fontSize="13" fill="#9ba1b5">
                {j.name}
              </text>
              <path className="candle-flame" d="M 0 -48 C 6 -40 6 -34 0 -30 C -6 -34 -6 -40 0 -48 Z" />
              <rect x="-2.5" y="-31" width="5" height="9" rx="1" fill="#9ba1b5" />
              {lit && (
                <text y="-56" textAnchor="middle" fontSize="11" fill="#f5b84b">
                  ringing
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hovered && (
        <div
          id="thread-tip"
          role="tooltip"
          data-testid="thread-tip"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink shadow-lg"
          style={{ left: `${(hovered.mid.x / TABLE.w) * 100}%`, top: `${(hovered.mid.y / TABLE.h) * 100}%` }}
        >
          <p className="font-medium">
            {nameOf(jacks, hovered.line.from)} → {nameOf(jacks, hovered.line.to)}
          </p>
          <p className="font-mono text-muted">{slash(hovered.line.allowedAnswers)}</p>
          <p>
            {trimBits(hovered.line.bitsLeft)} of {trimBits(hovered.line.budgetBits)} bits left
          </p>
        </div>
      )}
    </div>
  );
}
