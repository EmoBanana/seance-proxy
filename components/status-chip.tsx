import { Badge } from "@/components/ui/badge";
import { lineChip, type LineStatus } from "@/lib/decisions";

/** Line status: Open, Pending approval, Dead, Possessed, Closed. */
export function StatusChip({ status }: { status: LineStatus }) {
  const c = lineChip(status);
  return (
    <Badge tone={c.tone} title={c.help} data-testid="status-chip" data-status={status}>
      {c.label}
    </Badge>
  );
}
