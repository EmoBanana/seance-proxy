import Link from "next/link";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { decisionChip } from "@/lib/decisions";
import { COLOR, costNote, visualOf, type Visual } from "@/lib/board";
import { clock, nameOf, trimBits } from "@/lib/format";
import type { CallResult, Jack, LineView } from "@/lib/types";

const STAMP: Record<Visual | "closed", string> = { live: "Live", waiting: "Awaiting owner", possessed: "Possessed", dead: "Dead", closed: "Closed" };
const STAMP_TEXT: Record<Visual | "closed", string> = { live: "#8BFFCB", waiting: "#FFB547", possessed: "#FF8A95", dead: "#D8CCB2", closed: "#D8CCB2" };

/** "Ana asked it at 10:42: “…” → QUOTE_RM12K" on a parchment slip. */
export function lastCallText(c: CallResult | undefined): string {
  if (!c) return "No calls on this line yet.";
  const tail = c.value !== undefined && c.decision !== "SEALED" ? ` → ${c.value}` : ` → ${decisionChip(c).label}`;
  return `“${c.text}”${tail}`;
}

export interface PatchCardProps {
  line: LineView;
  jacks: readonly Jack[] | undefined;
  owns: readonly string[];
  lastCall: CallResult | undefined;
  onClose(id: string): void;
}

/** The selected line, as a patch card: what it may carry, what it has left, and what to do next. */
export function PatchCard({ line, jacks, owns, lastCall, onClose }: PatchCardProps) {
  const v = visualOf(line.status);
  const kind = v ?? "closed";
  const color = v ? COLOR[v] : COLOR.dead;
  const from = nameOf(jacks, line.from);
  const to = nameOf(jacks, line.to);
  const pct = line.budgetMillibits > 0 ? Math.max(0, Math.min(100, (line.bitsLeftMillibits / line.budgetMillibits) * 100)) : 0;
  const mine = owns.includes(line.to);
  const bits = `${trimBits(line.bitsLeft)} of ${trimBits(line.budgetBits)} bits left`;
  return (
    <section data-testid="patch-card" data-line={line.id} aria-labelledby="patch-title" className="flex min-w-0 flex-[1_1_520px] flex-col gap-[22px] rounded-[18px] border border-line bg-card p-7">
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="flex flex-col gap-2">
          <span className="eyebrow !tracking-[0.18em]">Patch card · the line you picked</span>
          <h2 id="patch-title" className="m-0 font-display text-4xl font-normal leading-[1.05] text-parchment">
            <Arrowed text={`${from} → ${to}`} />
          </h2>
        </div>
        <span data-testid="patch-stamp" className="inline-block -rotate-[4deg] rounded-md border-2 px-3.5 py-1.5 font-typewriter text-base uppercase tracking-[0.14em]" style={{ borderColor: color, color: STAMP_TEXT[kind] }}>
          {STAMP[kind]}
        </span>
      </div>

      <div className="flex flex-col gap-2.5">
        <span className="text-[13px] font-semibold text-muted">The only replies this line can carry</span>
        <ul aria-label="Allowed replies" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {line.allowedAnswers.map((a) => (
            <li key={a} className="slip rounded-md px-3 py-2 font-typewriter text-sm tracking-wide shadow-none">
              {a}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="text-[13px] font-semibold text-parchment">Bits left before the line hangs up</span>
          <span className="font-typewriter text-[15px]" style={{ color: STAMP_TEXT[kind] }}>
            {bits}
          </span>
        </div>
        <div role="meter" aria-label="Bits left on this line" aria-valuemin={0} aria-valuemax={line.budgetMillibits} aria-valuenow={Math.min(line.bitsLeftMillibits, line.budgetMillibits)} aria-valuetext={bits} className="relative h-3.5 overflow-hidden rounded-[7px] border border-line-strong bg-soot">
          <span data-testid="patch-meter" className="absolute inset-y-0 left-0 rounded-[7px]" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 14px ${color}` }} />
        </div>
        <span data-testid="cost-note" className="text-[13px] leading-normal text-muted">
          {costNote(line)}
        </span>
      </div>

      <dl className="m-0 flex flex-wrap gap-x-6 gap-y-4">
        <div className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1">
          <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Topics</dt>
          <dd className="m-0 text-[15px] text-parchment">{line.topics.join(", ")}</dd>
        </div>
        <div className="flex min-w-[160px] flex-[1_1_160px] flex-col gap-1">
          <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Ask the owner first</dt>
          <dd className="m-0 text-[15px] text-parchment">{line.askFirst ? `On. ${to} approves every reply.` : "Off. Replies go straight back."}</dd>
        </div>
      </dl>

      <div className="slip flex -rotate-[0.6deg] flex-col gap-1.5 rounded-lg px-4 py-3.5">
        <span className="font-engraved text-[13px] font-bold tracking-[0.16em] text-ink-brown">Last call on this line</span>
        <span className="font-typewriter text-[15px] leading-normal">{lastCallText(lastCall)}</span>
        {lastCall && <time className="font-engraved text-[13px] font-bold tracking-[0.1em] text-ink-brown" dateTime={new Date(lastCall.createdAt).toISOString()}>{clock(lastCall.createdAt)}</time>}
      </div>

      <div className="flex flex-wrap gap-2.5">
        {(line.status === "OPEN" || line.status === "DEAD") && (
          <Button asChild variant="primary">
            <Link href="/calls">Listen on the line</Link>
          </Button>
        )}
        {(line.status === "OPEN" || line.status === "DEAD") && mine && (
          <Button variant="danger" onClick={() => onClose(line.id)}>
            Close the line
          </Button>
        )}
        {line.status === "POSSESSED" && (
          <Button asChild variant="danger">
            <Link href="/quarantine">Open the crypt</Link>
          </Button>
        )}
        {line.status === "REQUESTED" && (
          <Button asChild variant="secondary" className="border-amber text-amber hover:text-amber">
            <a href="#requests">Review the request</a>
          </Button>
        )}
      </div>
    </section>
  );
}
