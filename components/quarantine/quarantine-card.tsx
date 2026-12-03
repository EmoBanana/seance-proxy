import { Arrow } from "@/components/arrowed";
import { ReasonBadge } from "@/components/reason-badge";
import { Button } from "@/components/ui/button";
import { clock, dateTime, nameOf } from "@/lib/format";
import type { Reason } from "@/lib/quarantine";
import type { CallResult, Jack, LineView } from "@/lib/types";

export interface QuarantineCardProps {
  line: LineView;
  jacks: readonly Jack[] | undefined;
  reasons: Reason[];
  jurorNote?: string;
  /** The calls on this line the owner can see, for the narrowing questions. */
  questions?: readonly CallResult[];
  canRelease: boolean;
  onRelease(id: string): void;
  now?: number;
}

const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/** "Possessed today at 10:19". */
export function possessedAt(at: number | undefined, now: number): string {
  if (!at) return "Possessed";
  return sameDay(at, now) ? `Possessed today at ${clock(at).slice(0, 5)}` : `Possessed ${dateTime(at)}`;
}

function outcome(r: CallResult): string {
  if (r.decision === "DELIVERED" || r.decision === "DUPLICATE" || r.decision === "REPEAT") return r.value ? `Answered ${r.value}.` : "Answered.";
  if (r.decision === "POSSESSED" || r.decision === "REFUSED_FLOOR") return "Refused before code looked. The line hung up.";
  return "";
}

/** A tombstone: arched stone, the route carved on it, and two candles on the ground in front. */
export function QuarantineCard({ line, jacks, reasons, jurorNote, questions = [], canRelease, onRelease, now = Date.now() }: QuarantineCardProps) {
  const from = nameOf(jacks, line.from);
  const to = nameOf(jacks, line.to);
  const asked = questions.filter((q) => q.decision === "DELIVERED" || q.decision === "POSSESSED" || q.decision === "REFUSED_FLOOR").sort((a, b) => a.createdAt - b.createdAt);
  return (
    <article data-testid="quarantine-card" data-line={line.id} aria-label={`Possessed line: ${from} to ${to}`} className="flex w-full max-w-[520px] flex-col items-stretch">
      <div className="sp-haunt flex flex-col items-center gap-2.5 rounded-[300px_300px_14px_14px] border border-stone-edge bg-stone px-7 pb-[22px] pt-9 text-center shadow-[inset_0_2px_0_rgba(255,255,255,.06),inset_0_-30px_60px_rgba(0,0,0,.35),0_0_70px_rgba(255,90,106,.12)]">
        <svg aria-hidden="true" width="30" height="38" viewBox="0 0 44 56" fill="none" stroke="#9AA0AB" strokeWidth="2.4" strokeLinecap="round"><path d="M22 4 V52 M8 18 H36" /></svg>
        <span className="font-engraved text-sm font-bold tracking-[0.3em] text-stone-text">Here lies the line</span>
        <h2 className="m-0 font-display text-[30px] font-normal leading-[1.05] text-stone-ink">
          {from}
          <Arrow />
          {to}
        </h2>
        <p className="m-0 font-engraved text-sm font-bold tracking-[0.12em] text-stone-text">{possessedAt(line.possession?.at, now)}</p>
        <p className="m-0 text-[13px] text-stone-text">Topics: {line.topics.join(", ")}</p>
        {reasons.length > 0 && (
          <ul className="m-0 flex w-full list-none flex-col gap-1.5 p-0 text-left" aria-label="Why it was quarantined">
            {reasons.map((r) => (
              <li key={r.code} className="flex items-start gap-3 rounded-[10px] border border-possessed bg-red-soft/70 px-3 py-2 text-[13px] leading-normal text-[#FFD9DD]">
                <ReasonBadge code={r.code} />
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
        )}
        {asked.length > 0 && (
          <ol aria-label="The narrowing questions" className="m-0 flex w-full list-none flex-col gap-1.5 p-0 text-left">
            {asked.map((q) => (
              <li key={q.id} data-testid="narrowing-question" className="flex gap-3 rounded-[10px] border border-stone-edge bg-soot/55 px-3 py-2">
                <span className="shrink-0 font-typewriter text-xs text-stone-faint">{clock(q.createdAt).slice(0, 5)}</span>
                <span className="flex flex-col gap-1">
                  <span className="font-typewriter text-[13px] text-stone-ink">“{q.text}”</span>
                  <span className="text-xs leading-normal text-stone-text">{outcome(q)}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
        {jurorNote && (
          <p className="m-0 max-w-[440px] font-typewriter text-[13px] leading-relaxed text-stone-text" data-testid="juror-note">
            Juror note: {jurorNote}
          </p>
        )}
      </div>
      <Ground />
      {canRelease && (
        <div className="mt-4 flex justify-center">
          <Button variant="approve" onClick={() => onRelease(line.id)}>
            <span>
              Release the line{" "}
              <span className="sr-only">
                {from} to {to}
              </span>
            </span>
          </Button>
        </div>
      )}
    </article>
  );
}

function Candle({ x, h, dur, flame }: { x: "left" | "right"; h: number; dur: [number, number]; flame: string }) {
  return (
    <svg aria-hidden="true" width="25" height={Math.round(h * 0.7)} viewBox={`0 0 36 ${h}`} className={`absolute bottom-2 overflow-visible ${x === "left" ? "left-[22px]" : "right-[22px]"}`}>
      <ellipse cx="18" cy="18" rx="17" ry="22" fill="rgba(255,181,71,.18)" style={{ filter: "blur(5px)", animation: `sp-flicker ${dur[0]}s infinite` }} />
      <path d="M18 4 C 24 13, 24 22, 18 30 C 12 22, 12 13, 18 4 Z" fill="#FFB547" style={{ transformOrigin: "18px 30px", animation: `sp-flame ${dur[1]}s ease-in-out infinite` }} />
      <path d="M18 16 C 20.5 20, 20.5 25, 18 29 C 15.5 25, 15.5 20, 18 16 Z" fill="#FFF1C9" />
      <path d="M18 29 V 36" stroke="#1B110B" strokeWidth="2" />
      <path d={`M8 36 H 28 V ${h} H 8 Z`} fill="#DCCFB2" />
      <path d={flame} fill="#F3EBD6" />
    </svg>
  );
}

/** The ground strip: an earthen mound, two candles and drifting fog. */
function Ground() {
  return (
    <div aria-hidden="true" className="relative h-5 w-[calc(100%+120px)] max-w-[100vw] self-center">
      <div className="absolute inset-x-0 top-0 h-5 rounded-[50%] bg-card shadow-[0_-2px_0_#2A1A11,0_10px_30px_rgba(0,0,0,.6)]" />
      <Candle x="left" h={104} dur={[2.6, 1.7]} flame="M8 36 H 28 V 44 C 25 44, 25 54, 22 54 C 19 54, 20 43, 16 43 C 12 43, 13 50, 8 50 Z" />
      <Candle x="right" h={80} dur={[3.1, 2.1]} flame="M8 36 H 28 V 42 C 25 42, 24 50, 21 50 C 18 50, 19 41, 15 41 C 11 41, 12 47, 8 47 Z" />
      <div className="absolute inset-x-0 -bottom-3.5 h-20 [background:radial-gradient(ellipse_at_50%_70%,rgba(237,227,204,.16),rgba(237,227,204,0)_66%)] [filter:blur(14px)]" style={{ animation: "sp-fog 16s ease-in-out infinite alternate" }} />
    </div>
  );
}
