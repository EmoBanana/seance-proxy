import { revealedGeometry, revealedText } from "@/lib/revealed";
import type { SecretView } from "@/lib/types";

/** A gauge: the public range is the track, the lit window is what callers could still believe, the brass bracket is the floor. */
export function RevealedBar({ secret }: { secret: Pick<SecretView, "declared" | "anyoneCouldKnow" | "floor" | "revealedBits" | "maxBits" | "label"> }) {
  const g = revealedGeometry(secret);
  const text = revealedText(secret);
  return (
    <div>
      <div role="img" aria-label={text} className="relative">
        <div className="relative h-[26px] overflow-hidden rounded-md border border-line-strong bg-soot">
          <div
            data-testid="revealed-segment"
            className="absolute inset-y-0 box-border border-x-[3px] border-ecto bg-ecto/20 shadow-[0_0_16px_rgba(139,255,203,.25)]"
            style={{ left: `${g.segmentLeft}%`, width: `${g.segmentWidth}%` }}
          />
        </div>
        <div className="relative mt-1 h-3">
          <div data-testid="revealed-bracket" className="absolute top-0 h-2 border-x-2 border-b-2 border-brass-light" style={{ left: `${g.bracketLeft}%`, width: `${g.bracketWidth}%` }} />
        </div>
      </div>
      <p className="mt-2 font-typewriter text-[15px] text-parchment" data-testid="revealed-text">
        {text}
      </p>
    </div>
  );
}
