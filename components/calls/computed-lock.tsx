import { Lock } from "lucide-react";
import { Tip } from "@/components/ui/tooltip";
import { COMPUTED_TIP } from "@/lib/decisions";

/** "computed in code": plain code read the file; the number never reached the model. Reachable by keyboard. */
export function ComputedLock() {
  return (
    <Tip content={COMPUTED_TIP}>
      <button type="button" data-testid="computed-lock" className="inline-flex min-h-8 items-center gap-1 rounded text-sm font-semibold text-ink-green" aria-label={`computed in code. ${COMPUTED_TIP}`}>
        <Lock aria-hidden className="h-3.5 w-3.5" />
        computed in code
      </button>
    </Tip>
  );
}
