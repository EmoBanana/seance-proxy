import { revealedGeometry, revealedText } from "@/lib/revealed";
import type { SecretView } from "@/lib/types";

/** What anyone could still believe about a secret: the public range is the track, the lit segment is what is left, the bracket is the floor. */
export function RevealedBar({ secret }: { secret: Pick<SecretView, "declared" | "anyoneCouldKnow" | "floor" | "revealedBits" | "maxBits" | "label"> }) {
  const g = revealedGeometry(secret);
  const text = revealedText(secret);
  return (
    <div>
      <div role="img" aria-label={text} className="relative">
        <div className="relative h-4 overflow-hidden rounded-full bg-raised">
          <div data-testid="revealed-segment" className="absolute inset-y-0 rounded-full bg-teal" style={{ left: `${g.segmentLeft}%`, width: `${g.segmentWidth}%` }} />
        </div>
        <div className="relative mt-1 h-3">
          <div data-testid="revealed-bracket" className="absolute top-0 h-2 border-x-2 border-b-2 border-amber" style={{ left: `${g.bracketLeft}%`, width: `${g.bracketWidth}%` }} />
        </div>
      </div>
      <p className="mt-2 text-sm text-ink" data-testid="revealed-text">
        {text}
      </p>
    </div>
  );
}
