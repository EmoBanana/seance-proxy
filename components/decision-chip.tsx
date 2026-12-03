import { decisionChip, stampInk } from "@/lib/decisions";
import type { CallResult } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The decision as a rubber stamp. The ink follows the decision; it sits on a parchment slip or a ledger page. */
export function DecisionChip({ result, small }: { result: Pick<CallResult, "decision" | "status">; small?: boolean }) {
  const c = decisionChip(result);
  return (
    <span
      data-testid="decision-chip"
      data-tone={c.tone}
      title={c.help}
      className={cn("stamp", small && "!rotate-0 !border-2 !px-2 !py-0.5 !text-[13px] !tracking-[0.04em]")}
      style={{ color: stampInk(result) }}
    >
      {c.label}
    </span>
  );
}
