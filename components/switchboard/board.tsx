"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, type KeyboardEvent } from "react";
import { Arrowed } from "@/components/arrowed";
import { COLOR, H, ROW_Y, W, WORD, callerDim, cordStyle, focusOf, lampOf, layoutBoard, placeTags, visualOf, worstOf, type CordPlan, type Visual } from "@/lib/board";
import { nameOf } from "@/lib/format";
import type { Approval, Jack, LineView } from "@/lib/types";
import { cn } from "@/lib/utils";

const pct = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`;
const at = (x: number, y: number) => ({ left: pct(x, W), top: pct(y, H) });
const CENTRED = "absolute -translate-x-1/2 -translate-y-1/2";
const PLATE = "flex items-center gap-[9px] rounded-md border bg-card px-3 py-1.5 shadow-[inset_0_1px_0_rgba(244,213,141,.16),0_4px_10px_rgba(0,0,0,.5)] whitespace-nowrap";
const DASHED = "flex min-h-11 items-center gap-2 whitespace-nowrap rounded-md border border-dashed border-brass bg-card/85 px-3 text-[13px] font-semibold text-gilt no-underline hover:bg-walnut hover:text-gilt";
const LAMP: Record<"live" | "waiting" | "possessed", string> = { live: COLOR.live, waiting: COLOR.waiting, possessed: COLOR.possessed };

export interface BoardProps {
  /** The plate on the cabinet: "The Midnight Exchange · Board No. 1" or "Panel · Engineering". */
  title: string;
  agents: readonly Jack[];
  jacks: readonly Jack[];
  lines: readonly LineView[];
  approvals: readonly Approval[];
  /** Jacks with a call ringing. */
  ringing: ReadonlySet<string>;
  /** Time of the latest call per line id. */
  activity: ReadonlyMap<string, number>;
  selectedId: string | undefined;
  onSelect(lineId: string): void;
  /** The focused jack, or null. */
  focus: string | null;
  onFocus(agent: string | null): void;
  onWhitelist(): void;
  onList(): void;
}

export const agentSub = (j: Pick<Jack, "answeredBy">): string => (j.answeredBy === "familiar" ? "Familiar · asks first" : "Vault");

export function callerSub(lines: readonly LineView[]): string {
  const n = (v: Visual) => lines.filter((l) => l.status === (v === "live" ? "OPEN" : v === "waiting" ? "REQUESTED" : v === "possessed" ? "POSSESSED" : "DEAD")).length;
  const parts = ([["live", "live"], ["waiting", "waiting"], ["possessed", "possessed"], ["dead", "dead"]] as const).filter(([v]) => n(v) > 0).map(([v, w]) => `${n(v)} ${w}`);
  return parts.join(" · ") || "no lines";
}

export function Board({ title, agents, jacks, lines, approvals, ringing, activity, selectedId, onSelect, focus, onFocus, onWhitelist, onList }: BoardProps) {
  const layout = useMemo(() => layoutBoard(agents, lines, activity), [agents, lines, activity]);
  const focusId = focus;
  const drawn = layout.cords;
  const tagged = useMemo(() => (focusId === null ? drawn : drawn.filter((c) => c.line.to === focusId)), [drawn, focusId]);
  const tags = useMemo(() => placeTags(tagged.map((c) => ({ id: c.line.id, fx: c.fx, tx: c.tx })), layout.obstacles), [tagged, layout.obstacles]);

  const panelIds = useMemo(() => new Set(agents.map((a) => a.id)), [agents]);
  const count = (v: Visual) => lines.filter((l) => panelIds.has(l.to) && visualOf(l.status) === v).length;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && focusId !== null) {
      e.stopPropagation();
      onFocus(null);
    }
  };

  return (
    <section aria-labelledby="board-title" onKeyDown={onKey} className="walnut flex flex-col gap-3.5 rounded-[20px] px-[22px] pb-[22px] pt-[18px] shadow-[inset_0_1px_0_rgba(244,213,141,.14),0_40px_80px_rgba(0,0,0,.55),0_0_90px_rgba(139,255,203,.05)]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="board-title" className="plate">
          {title}
        </h2>
        <ul aria-label="Cord legend" className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0 text-[13px] text-body">
          <li className="flex items-center gap-2">
            <svg aria-hidden="true" width="34" height="12" viewBox="0 0 34 12"><path d="M2 6 H32" fill="none" stroke="#8BFFCB" strokeWidth="4" strokeLinecap="round" /></svg>Live · {count("live")}
          </li>
          <li className="flex items-center gap-2">
            <svg aria-hidden="true" width="34" height="12" viewBox="0 0 34 12"><path d="M2 6 H32" fill="none" stroke="#FFB547" strokeWidth="4" strokeDasharray="6 5" /></svg>Waiting for its owner · {count("waiting")}
          </li>
          <li className="flex items-center gap-2">
            <svg aria-hidden="true" width="34" height="12" viewBox="0 0 34 12"><path d="M2 6 Q 7 1, 12 6 T 22 6 T 32 6" fill="none" stroke="#FF5A6A" strokeWidth="3" strokeLinecap="round" /></svg>Possessed · {count("possessed")}
          </li>
          <li className="flex items-center gap-2">
            <svg aria-hidden="true" width="34" height="12" viewBox="0 0 34 12"><path d="M2 6 H32" fill="none" stroke="#6B6F7A" strokeWidth="3" strokeLinecap="round" /></svg>Dead · {count("dead")}
          </li>
        </ul>
      </div>
      {focusId !== null && (
        <p className="m-0 text-[13px] text-body">
          Showing only {nameOf(jacks, focusId)}’s cords.{" "}
          <button type="button" onClick={() => onFocus(null)} className="min-h-11 rounded-full px-3 font-semibold text-gilt underline">
            Show every cord
          </button>{" "}
          <span className="text-muted">(or press Esc)</span>
        </p>
      )}

      <div className="overflow-x-auto rounded-[14px]">
        <div data-testid="board-face" className="relative aspect-[1100/460] min-w-[880px] rounded-[14px] bg-board shadow-[inset_0_0_0_1px_#4A3121,inset_0_18px_40px_rgba(0,0,0,.6),inset_0_0_120px_rgba(0,0,0,.5)]">
          <Defs />
          <Screws />
          <svg aria-hidden="true" width="150" height="150" viewBox="0 0 150 150" className="pointer-events-none absolute left-0 top-0 fill-none" stroke="rgba(237,227,204,.2)" strokeWidth="1"><path d={WEB} /></svg>
          <svg aria-hidden="true" width="120" height="120" viewBox="0 0 150 150" className="pointer-events-none absolute right-0 top-0 -scale-x-100 fill-none" stroke="rgba(237,227,204,.2)" strokeWidth="1.2"><path d={WEB} /></svg>
          <span className="absolute left-[3.5%] top-[3.2%] font-engraved text-[13px] font-bold tracking-[0.22em] text-muted">Agents · they answer</span>
          <span className="absolute bottom-[3.2%] left-[3.5%] font-engraved text-[13px] font-bold tracking-[0.22em] text-muted">Callers · they ask</span>
          <span className="absolute bottom-[3.2%] right-[3.5%] font-engraved text-[13px] font-bold tracking-[0.22em] text-faint">Spirit telephone · est. 1920</span>
          <span aria-hidden="true" className="sp-flicker-slow absolute left-[86.5%] top-[51%] -translate-x-1/2 -translate-y-1/2 -rotate-[5deg] whitespace-nowrap text-center font-typewriter text-[13px] leading-normal text-ecto/60 [text-shadow:0_0_12px_rgba(139,255,203,.5)]">
            No operator on duty.<br />The board runs itself.
          </span>

          <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {layout.trunks.map((t) => (
              <g key={`trunk-${t.to}`} opacity={focusId === null || focusId === t.to ? 0.9 : 0.3}>
                <path d={t.d} fill="none" stroke="#050302" strokeWidth="9" strokeLinecap="round" opacity=".3" />
                <path d={t.d} fill="none" stroke="#C9A45C" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 7" />
              </g>
            ))}
            {drawn.map((c) => (
              <Cord key={c.line.id} cord={c} selected={c.line.id === selectedId} focus={focusOf(focusId, c.line.to)} />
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
                  aria-label={`${a.name}, ${agentSub(a)}, ${mine} ${mine === 1 ? "line" : "lines"}. ${on ? "Show every cord." : "Show only its cords."}`}
                  onClick={() => onFocus(on ? null : a.id)}
                  style={{ ...at(x, ROW_Y.agentName), opacity: focusId === null || on ? 1 : 0.6 }}
                  className={cn(CENTRED, PLATE, "min-h-11 cursor-pointer text-left", on ? "border-ecto shadow-[0_0_0_1px_#8BFFCB,0_0_22px_rgba(139,255,203,.35)]" : "border-brass-edge")}
                >
                  <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-full", ringing.has(a.id) ? "sp-flicker-fast" : "sp-flicker")} style={{ background: LAMP[lamp], boxShadow: `0 0 12px ${LAMP[lamp]}` }} />
                  <span className="flex flex-col gap-px">
                    <span className="font-engraved text-lg font-bold leading-[1.1] tracking-[0.06em] text-gilt">{a.name}</span>
                    <span className="text-[11px] text-muted">{agentSub(a)}</span>
                  </span>
                </button>
                <span aria-hidden="true" className={cn(CENTRED, "socket h-[46px] w-[46px]")} style={{ ...at(x, ROW_Y.agentSocket), opacity: focusId === null || on ? 1 : 0.6 }} />
              </div>
            );
          })}
          <Link href="/agents/new" className={cn(CENTRED, DASHED)} style={at(layout.spareAgentX, ROW_Y.agentName)}>
            <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
            Plug in an agent
          </Link>
          <span aria-hidden="true" className={cn(CENTRED, "box-border h-11 w-11 rounded-full border-2 border-dashed border-brass-edge bg-[#0C0806]")} style={at(layout.spareAgentX, ROW_Y.agentSocket)} />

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
                aria-label={`${from} to ${to} line, ${WORD[c.visual]}. Show its patch card.`}
                onClick={() => onSelect(c.line.id)}
                style={{ ...at(p.x, p.y), transform: `translate(-50%, -50%) rotate(${p.rot}deg)` }}
                className="absolute z-10 flex min-h-11 cursor-pointer items-center border-0 bg-transparent px-1"
              >
                <span className="flex items-center gap-2 whitespace-nowrap rounded-[4px_14px_14px_4px] bg-parchment py-1.5 pl-[9px] pr-3 font-typewriter text-[13px] text-ink" style={{ boxShadow: on ? `0 0 0 3px ${COLOR[c.visual]}, 0 0 24px ${COLOR[c.visual]}` : "0 6px 14px rgba(0,0,0,.55)" }}>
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
                <span aria-hidden="true" className={cn(CENTRED, "socket h-[46px] w-[46px]")} style={{ ...at(c.x, ROW_Y.callerSocket), opacity: o }} />
                <span className={cn(CENTRED, PLATE, "border-brass-edge")} style={{ ...at(c.x, ROW_Y.callerName), opacity: o }}>
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: LAMP[lamp], boxShadow: `0 0 12px ${LAMP[lamp]}` }} />
                  <span className="flex flex-col gap-px">
                    <span className="font-engraved text-lg font-bold leading-[1.1] tracking-[0.06em] text-gilt">{j?.name ?? c.jack}</span>
                    <span className="text-[11px] text-muted">{callerSub(c.lines)}</span>
                  </span>
                </span>
              </div>
            );
          })}
          {layout.overflow && (
            <div>
              <span aria-hidden="true" className={cn(CENTRED, "socket h-[46px] w-[46px]")} style={at(layout.overflow.x, ROW_Y.callerSocket)} />
              <button type="button" onClick={onList} aria-label={`${layout.overflow.jacks.length} more callers. Open the list.`} className={cn(CENTRED, PLATE, "min-h-11 cursor-pointer border-brass text-left")} style={at(layout.overflow.x, ROW_Y.callerName)}>
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-brass shadow-[0_0_12px_#C9A45C]" />
                <span className="flex flex-col gap-px">
                  <span className="font-engraved text-lg font-bold leading-[1.1] tracking-[0.06em] text-gilt">+{layout.overflow.jacks.length} more</span>
                  <span className="text-[11px] text-muted">Open the list</span>
                </span>
              </button>
            </div>
          )}
          <span aria-hidden="true" className={cn(CENTRED, "box-border h-11 w-11 rounded-full border-2 border-dashed border-brass-edge bg-[#0C0806]")} style={at(layout.whitelistX, ROW_Y.callerSocket)} />
          <button type="button" onClick={onWhitelist} className={cn(CENTRED, DASHED)} style={at(layout.whitelistX, ROW_Y.callerName)}>
            <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
            Whitelist a caller
          </button>
        </div>
      </div>
    </section>
  );
}

function Cord({ cord, selected, focus }: { cord: CordPlan; selected: boolean; focus: null | "in" | "out" }) {
  const s = cordStyle(cord.visual, { selected, focus });
  const anim = s.anim === "flow" ? "sp-flow 1.4s linear infinite" : s.anim === "flicker" ? "sp-flicker 2.4s infinite" : undefined;
  return (
    <g data-testid="cord" data-line={cord.line.id} data-status={cord.line.status} data-opacity={s.opacity}>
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

