"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Arrowed } from "@/components/arrowed";
import { COLOR, H, ROW_Y, W, WORD, boxSizes, callerDim, cordStyle, lampOf, layoutBoard, placeTags, worstOf, type CordPlan, type Visual } from "@/lib/board";
import { nameOf } from "@/lib/format";
import type { Approval, Jack, LineView } from "@/lib/types";
import { edgeMask, useEdgeFade } from "@/lib/use-edge-fade";
import { cn } from "@/lib/utils";

const pct = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`;
const at = (x: number, y: number) => ({ left: pct(x, W), top: pct(y, H) });
const CENTRED = "absolute -translate-x-1/2 -translate-y-1/2";
const PLATE = "flex min-h-[34px] items-center gap-[7px] rounded-md border bg-card px-[9px] py-[3px] shadow-[inset_0_1px_0_rgba(244,213,141,.16),0_4px_10px_rgba(0,0,0,.5)] whitespace-nowrap";
const DASHED = "flex min-h-[30px] items-center gap-[5px] whitespace-nowrap rounded-md border border-dashed border-brass bg-card/85 px-[9px] text-xs font-semibold text-gilt no-underline hover:bg-walnut hover:text-gilt";
const LAMP: Record<"live" | "waiting" | "possessed", string> = { live: COLOR.live, waiting: COLOR.waiting, possessed: COLOR.possessed };

export interface BoardProps {
  agents: readonly Jack[];
  jacks: readonly Jack[];
  lines: readonly LineView[];
  approvals: readonly Approval[];
  /** Jacks with a call ringing. */
  ringing: ReadonlySet<string>;
  /** Time of the latest call per line id. */
  activity: ReadonlyMap<string, number>;
  selectedId: string | undefined;
  onSelect(line: LineView): void;
  /** The one focused agent. */
  focus: string;
  onFocus(agent: string): void;
  onWhitelist(): void;
  /** "+N more": the grid shows every caller. */
  onList(): void;
}

export const agentSub = (j: Pick<Jack, "answeredBy">): string => (j.answeredBy === "familiar" ? "Familiar" : "Vault");

export function callerSub(lines: readonly LineView[]): string {
  const n = (v: Visual) => lines.filter((l) => l.status === (v === "live" ? "OPEN" : v === "waiting" ? "REQUESTED" : v === "possessed" ? "POSSESSED" : "DEAD")).length;
  const parts = ([["live", "live"], ["waiting", "waiting"], ["possessed", "possessed"], ["dead", "dead"]] as const).filter(([v]) => n(v) > 0).map(([v, w]) => `${n(v)} ${w}`);
  return parts.join(" · ") || "no lines";
}

/** The engraved corner labels need a face at least this wide, the ghost text a little more; narrower, they would sit on the nameplates. */
export const LABELS_MIN = 760;
export const GHOST_MIN = 860;
/** Before the first measure (server render, tests without layout) the face counts as wide. */
export const showLabels = (faceWidth: number | undefined): boolean => faceWidth === undefined || faceWidth >= LABELS_MIN;
export const showGhost = (faceWidth: number | undefined): boolean => faceWidth === undefined || faceWidth >= GHOST_MIN;

/** The rendered width of the board face, re-measured on resize (undefined until the first measure, e.g. in tests without layout). */
export function useFaceWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = el.getBoundingClientRect().width;
      setWidth(w > 0 ? Math.round(w) : undefined);
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

export function Board({ agents, jacks, lines, approvals, ringing, activity, selectedId, onSelect, focus, onFocus, onWhitelist, onList }: BoardProps) {
  const { ref: faceRef, width: faceWidth } = useFaceWidth();
  const scroller = useRef<HTMLDivElement>(null);
  const edges = useEdgeFade(scroller);
  const sizes = useMemo(() => boxSizes(faceWidth), [faceWidth]);
  const layout = useMemo(() => layoutBoard(agents, lines, activity, sizes), [agents, lines, activity, sizes]);
  const focusId = focus;
  // dimmed cords first, the focused agent's on top
  const drawn = useMemo(() => [...layout.cords].sort((a, b) => Number(a.line.to === focusId) - Number(b.line.to === focusId)), [layout.cords, focusId]);
  const tagged = useMemo(() => layout.cords.filter((c) => c.line.to === focusId), [layout.cords, focusId]);
  const tags = useMemo(() => placeTags(tagged.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), layout.obstacles, sizes.tag), [tagged, layout.obstacles, sizes.tag]);

  return (
    <div ref={scroller} style={edgeMask(edges)} className="relative overflow-x-auto rounded-[14px]">
        <div ref={faceRef} data-testid="board-face" className="relative aspect-[1100/460] min-w-[620px] rounded-[14px] bg-board shadow-[inset_0_0_0_1px_#4A3121,inset_0_18px_40px_rgba(0,0,0,.6),inset_0_0_120px_rgba(0,0,0,.5)]">
          <Defs />
          <Screws />
          <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150" className="pointer-events-none absolute left-0 top-0 fill-none" stroke="rgba(237,227,204,.2)" strokeWidth="1"><path d={WEB} /></svg>
          <svg aria-hidden="true" width="120" height="120" viewBox="0 0 150 150" className="pointer-events-none absolute right-0 top-0 -scale-x-100 fill-none" stroke="rgba(237,227,204,.2)" strokeWidth="1.2"><path d={WEB} /></svg>
          {showLabels(faceWidth) && (
          <>
          <span className="absolute left-[3.5%] top-[3.2%] font-engraved text-[11px] font-bold leading-none tracking-[0.22em] text-muted">Agents · they answer</span>
          <span className="absolute bottom-[3.2%] left-[3.5%] font-engraved text-[11px] font-bold leading-none tracking-[0.22em] text-muted">Callers · they ask</span>
          <span className="absolute bottom-[3.2%] right-[3.5%] font-engraved text-[11px] font-bold leading-none tracking-[0.22em] text-faint">Spirit telephone · est. 1920</span>
          </>
          )}
          {showGhost(faceWidth) && (
          <span aria-hidden="true" style={at(905, 229)} className="sp-flicker-slow absolute -translate-x-1/2 -translate-y-1/2 -rotate-[5deg] whitespace-nowrap text-center font-typewriter text-[11px] leading-normal text-ecto/60 [text-shadow:0_0_12px_rgba(139,255,203,.5)]">
            No operator on duty.<br />The board runs itself.
          </span>
          )}

          <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {layout.trunks.map((t) => (
              <g key={`trunk-${t.to}`} opacity={focusId === t.to ? 0.9 : 0.3}>
                <path d={t.d} fill="none" stroke="#050302" strokeWidth="9" strokeLinecap="round" opacity=".3" />
                <path d={t.d} fill="none" stroke="#C9A45C" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 7" />
              </g>
            ))}
            {drawn.map((c) => (
              <Cord key={c.line.id} cord={c} selected={c.line.id === selectedId} focused={c.line.to === focusId} />
            ))}
          </svg>

          {agents.map((a) => {
            const x = layout.agentX.get(a.id)!;
            const lamp = lampOf(a.id, lines, approvals);
            const mine = lines.filter((l) => l.to === a.id && l.status !== "CLOSED").length;
            const on = focusId === a.id;
            return (
              <div key={a.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${a.name}, ${agentSub(a)}, ${mine} ${mine === 1 ? "line" : "lines"}. Focus its cords.`}
                  onClick={() => onFocus(a.id)}
                  style={{ ...at(x, ROW_Y.agentName), opacity: on ? 1 : 0.75 }}
                  className={cn(CENTRED, PLATE, "cursor-pointer text-left", on ? "border-ecto shadow-[0_0_0_1px_#8BFFCB,0_0_22px_rgba(139,255,203,.35)]" : "border-brass-edge")}
                >
                  <span aria-hidden="true" className={cn("rounded-full", ringing.has(a.id) ? "sp-flicker-fast" : "sp-flicker", "h-2 w-2")} style={{ background: LAMP[lamp], boxShadow: `0 0 12px ${LAMP[lamp]}` }} />
                  <span className="flex flex-col gap-px">
                    <span className="font-engraved text-[15px] font-bold leading-[1.1] tracking-[0.06em] text-gilt">{a.name}</span>
                    <span className="text-[10.5px] text-muted">{agentSub(a)}</span>
                  </span>
                </button>
                <span aria-hidden="true" className={cn(CENTRED, "socket h-9 w-9")} style={{ ...at(x, ROW_Y.agentSocket), opacity: on ? 1 : 0.75 }} />
              </div>
            );
          })}
          <Link href="/agents/new" className={cn(CENTRED, DASHED)} style={at(layout.spareAgentX, ROW_Y.agentName)}>
            <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
            Plug in
          </Link>
          <span aria-hidden="true" className={cn(CENTRED, "box-border h-[34px] w-[34px] rounded-full border-2 border-dashed border-brass-edge bg-[#0C0806]")} style={at(layout.spareAgentX, ROW_Y.agentSocket)} />

          {tagged.map((c) => {
            const p = tags.get(c.line.id);
            if (!p) return null;
            const from = nameOf(jacks, c.line.from);
            const to = nameOf(jacks, c.line.to);
            const on = c.line.id === selectedId;
            return (
              <button
                key={`tag-${c.line.id}`}
                type="button"
                data-testid="line-tag"
                data-line={c.line.id}
                aria-pressed={on}
                aria-label={`${from} to ${to} line, ${WORD[c.visual]}. Show its line.`}
                onClick={() => onSelect(c.line)}
                style={{ ...at(p.x, p.y), transform: `translate(-50%, -50%) rotate(${p.rot}deg)` }}
                className="absolute z-10 flex min-h-[26px] cursor-pointer items-center border-0 bg-transparent p-0"
              >
                <span className="flex items-center gap-2 whitespace-nowrap rounded-[4px_14px_14px_4px] bg-parchment py-1 pl-[7px] pr-[9px] font-typewriter text-xs text-ink" style={{ boxShadow: on ? `0 0 0 3px ${COLOR[c.visual]}, 0 0 24px ${COLOR[c.visual]}` : "0 6px 14px rgba(0,0,0,.55)" }}>
                  <span aria-hidden="true" className="h-[9px] w-[9px] rounded-full bg-soot" style={{ boxShadow: `inset 0 0 0 2px ${COLOR[c.visual]}` }} />
                  <Arrowed text={`${from} → ${to}`} />
                </span>
              </button>
            );
          })}

          {layout.callers.map((c) => {
            const j = jacks.find((x) => x.id === c.jack);
            const lamp = worstOf(c.lines.flatMap((l) => (l.status === "OPEN" ? ["live" as const] : l.status === "REQUESTED" ? ["waiting" as const] : l.status === "POSSESSED" ? ["possessed" as const] : [])));
            const o = callerDim(focusId, c.lines);
            return (
              <div key={c.jack} data-testid="caller" data-caller={c.jack}>
                <span aria-hidden="true" className={cn(CENTRED, "socket h-9 w-9")} style={{ ...at(c.x, ROW_Y.callerSocket), opacity: o }} />
                <span className={cn(CENTRED, PLATE, "border-brass-edge")} style={{ ...at(c.x, ROW_Y.callerName), opacity: o }}>
                  <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: LAMP[lamp], boxShadow: `0 0 12px ${LAMP[lamp]}` }} />
                  <span className="flex flex-col gap-px">
                    <span className="font-engraved text-[15px] font-bold leading-[1.1] tracking-[0.06em] text-gilt">{j?.name ?? c.jack}</span>
                    <span className="text-[10.5px] text-muted">{callerSub(c.lines)}</span>
                  </span>
                </span>
              </div>
            );
          })}
          {layout.overflow && (
            <div>
              <span aria-hidden="true" className={cn(CENTRED, "socket h-9 w-9")} style={at(layout.overflow.x, ROW_Y.callerSocket)} />
              <button type="button" onClick={onList} aria-label={`${layout.overflow.jacks.length} more callers. Open the list.`} className={cn(CENTRED, PLATE, "cursor-pointer border-brass text-left")} style={at(layout.overflow.x, ROW_Y.callerName)}>
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brass shadow-[0_0_12px_#C9A45C]" />
                <span className="flex flex-col gap-px">
                  <span className="font-engraved text-[15px] font-bold leading-[1.1] tracking-[0.06em] text-gilt">+{layout.overflow.jacks.length} more</span>
                  <span className="text-[10.5px] text-muted">Open the list</span>
                </span>
              </button>
            </div>
          )}
          <span aria-hidden="true" className={cn(CENTRED, "box-border h-[34px] w-[34px] rounded-full border-2 border-dashed border-brass-edge bg-[#0C0806]")} style={at(layout.whitelistX, ROW_Y.callerSocket)} />
          <button type="button" onClick={onWhitelist} className={cn(CENTRED, DASHED)} style={at(layout.whitelistX, ROW_Y.callerName)}>
            <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
            Whitelist
          </button>
        </div>
      </div>
  );
}

function Cord({ cord, selected, focused }: { cord: CordPlan; selected: boolean; focused: boolean }) {
  const s = cordStyle(cord.visual, { selected, focused });
  const anim = s.anim === "flow" ? "sp-flow 1.4s linear infinite" : s.anim === "flicker" ? "sp-flicker 2.4s infinite" : undefined;
  return (
    <g data-testid="cord" data-line={cord.line.id} data-status={cord.line.status} data-opacity={s.opacity} data-focused={focused}>
      <path d={cord.d} fill="none" stroke="#050302" strokeWidth="11" strokeLinecap="round" opacity={s.shade} />
      <path d={cord.d} fill="none" stroke={s.stroke} strokeWidth={s.width} strokeLinecap="round" {...(s.dash ? { strokeDasharray: s.dash } : {})} opacity={s.opacity} {...(s.filter ? { filter: `url(#sp-${s.filter})` } : {})} style={anim ? { animation: anim } : undefined} />
      {s.current > 0 && <path d={cord.d} fill="none" stroke="#F2FFF9" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="2 30" opacity={s.current} style={{ animation: "sp-current 2.2s linear infinite" }} />}
    </g>
  );
}

function Defs() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute h-0 w-0 overflow-hidden">
      <defs>
        <filter id="sp-ecto" filterUnits="userSpaceOnUse" x="-60" y="-60" width="1220" height="580">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="sp-possessed" filterUnits="userSpaceOnUse" x="-60" y="-60" width="1220" height="580">
          <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="16" xChannelSelector="R" yChannelSelector="G" result="warp" />
          <feGaussianBlur in="warp" stdDeviation="2.5" result="glow" />
          <feMerge><feMergeNode in="glow" /><feMergeNode in="warp" /></feMerge>
        </filter>
      </defs>
    </svg>
  );
}

function Screws() {
  const screw = (cls: string, angle: number) => (
    <span aria-hidden="true" className={cn("absolute h-3 w-3 rounded-full shadow-[0_1px_2px_rgba(0,0,0,.6)]", cls)} style={{ background: `linear-gradient(${angle}deg, #B08A4A 0%, #B08A4A 44%, #3B2716 44%, #3B2716 56%, #B08A4A 56%)` }} />
  );
  return (
    <>
      {screw("left-3 top-3", 135)}
      {screw("right-3 top-3", 45)}
      {screw("bottom-3 left-3", 45)}
      {screw("bottom-3 right-3", 135)}
    </>
  );
}

const WEB = "M0 0 L150 0 M0 0 L139 45 M0 0 L115 96 M0 0 L64 127 M0 0 L0 150 M18 0 Q15 3 19 6 Q15 8 17 14 Q10 13 9 17 Q4 16 0 21 M44 0 Q33 5 37 12 Q28 16 32 27 Q22 28 21 40 Q8 33 0 40 M63 0 Q53 9 65 21 Q46 25 47 39 Q31 40 30 59 Q12 53 0 71 M99 0 Q75 11 84 27 Q64 36 73 62 Q46 56 38 75 Q16 69 0 92 M120 0 Q100 16 123 40 Q87 47 88 74 Q59 76 57 111 Q23 91 0 110";

