import { Badge } from "@/components/ui/badge";
import { decisionChip } from "@/lib/decisions";
import type { CallResult } from "@/lib/types";

export function DecisionChip({ result }: { result: Pick<CallResult, "decision" | "status"> }) {
  const c = decisionChip(result);
  return (
    <Badge tone={c.tone} title={c.help} data-testid="decision-chip">
      {c.label}
    </Badge>
  );
}
