import Link from "next/link";
import { Button } from "@/components/ui/button";
import { COLOR, visualOf, type Visual } from "@/lib/board";
import { decisionChip } from "@/lib/decisions";
import { clock, nameOf } from "@/lib/format";
import { bitsLine } from "@/lib/patchbay";
import type { CallResult, Jack, LineView } from "@/lib/types";

const STAMP: Record<Visual | "closed", string> = { live: "Live", waiting: "Awaiting owner", possessed: "Possessed", dead: "Dead", closed: "Closed" };
const STAMP_TEXT: Record<Visual | "closed", string> = { live: "#8BFFCB", waiting: "#FFB547", possessed: "#FF8A95", dead: "#D8CCB2", closed: "#D8CCB2" };

/** "“…” → QUOTE_RM12K" for the slip; "No calls on this line yet." when the line has none. */
export function lastCallText(c: CallResult | undefined): string {
  if (!c) return "No calls on this line yet.";
  const tail = c.value !== undefined && c.decision !== "SEALED" ? ` → ${c.value}` : ` → ${decisionChip(c).label}`;
  return `“${c.text}”${tail}`;
}

export interface LinePanelProps {
  line: LineView;
  jacks: readonly Jack[] | undefined;
  owns: readonly string[];
  lastCall: CallResult | undefined;
  onClose(id: string): void;
  onRelease(id: string): void;
}

/** The line itself: status stamp, allowed replies, bits, the last call and what to do next. */
export function LineDetails({ line, jacks, owns, lastCall, onClose, onRelease }: LinePanelProps) {
  const v = visualOf(line.status);
  const kind = v ?? "closed";
  const color = v ? COLOR[v] : COLOR.dead;
  const pct = line.budgetMillibits > 0 ? Math.max(0, Math.min(100, (line.bitsLeftMillibits / line.budgetMillibits) * 100)) : 0;
  const owner = owns.includes(line.to);
  const bits = bitsLine(line);
  return (
    <div data-testid="line-panel" data-line={line.id} className="flex flex-col gap-2.5">
      <span data-testid="patch-stamp" className="inline-block w-fit -rotate-[3deg] rounded-md border-2 px-2.5 py-0.5 font-typewriter text-[13px] uppercase tracking-[0.12em]" style={{ borderColor: color, color: STAMP_TEXT[kind] }}>
        {STAMP[kind]}
      </span>
      <ul aria-label="Allowed replies" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {line.allowedAnswers.map((a) => (
          <li key={a} className="slip rounded-md px-2 py-1 font-typewriter text-xs shadow-none">
            {a}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1">
        <div role="meter" aria-label="Bits left on this line" aria-valuemin={0} aria-valuemax={line.budgetMillibits} aria-valuenow={Math.min(line.bitsLeftMillibits, line.budgetMillibits)} aria-valuetext={bits} className="relative h-1.5 overflow-hidden rounded-md border border-line-strong bg-soot">
          <span data-testid="patch-meter" className="absolute inset-y-0 left-0 rounded-md" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 12px ${color}` }} />
        </div>
        <span data-testid="bits-line" className="text-xs text-body">
          {bits}
        </span>
      </div>
      {line.askFirst && <p className="m-0 text-[13px] text-body">Ask first: {nameOf(jacks, line.to)} approves every reply</p>}
      <div className="slip flex flex-col gap-1 rounded-lg px-3 py-2">
        <span className="font-engraved text-[11px] font-bold tracking-[0.16em] text-ink-brown">Last call</span>
        <span className="font-typewriter text-[13px] leading-[1.45]">{lastCallText(lastCall)}</span>
        {lastCall && (
          <time className="font-engraved text-xs font-bold tracking-[0.1em] text-ink-brown" dateTime={new Date(lastCall.createdAt).toISOString()}>
            {clock(lastCall.createdAt)}
          </time>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {(line.status === "OPEN" || line.status === "DEAD") && (
          <Button asChild variant="primary">
            <Link href="/calls">Listen on the line</Link>
          </Button>
        )}
        {line.status === "POSSESSED" && (
          <Button asChild variant="danger">
            <Link href="/quarantine">Open the crypt</Link>
          </Button>
        )}
        {owner && (line.status === "OPEN" || line.status === "DEAD") && (
          <button type="button" onClick={() => onClose(line.id)} className="min-h-8 rounded-full px-2 text-[13px] font-semibold text-possessed-text underline-offset-4 hover:underline">
            Close the line
          </button>
        )}
        {owner && line.status === "POSSESSED" && (
          <button type="button" onClick={() => onRelease(line.id)} className="min-h-8 rounded-full px-2 text-[13px] font-semibold text-gilt underline-offset-4 hover:underline">
            Release
          </button>
        )}
      </div>
    </div>
  );
}
