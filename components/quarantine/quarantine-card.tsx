import { Skull } from "lucide-react";
import { Arrow, Arrowed } from "@/components/arrowed";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { nameOf } from "@/lib/format";
import type { Reason } from "@/lib/quarantine";
import type { Jack, LineView } from "@/lib/types";

export function QuarantineCard({ line, jacks, reasons, jurorNote, canRelease, onRelease }: { line: LineView; jacks: readonly Jack[] | undefined; reasons: Reason[]; jurorNote?: string; canRelease: boolean; onRelease(id: string): void }) {
  const from = nameOf(jacks, line.from);
  const to = nameOf(jacks, line.to);
  return (
    <Card data-testid="quarantine-card" data-line={line.id} aria-label={`Possessed line: ${from} to ${to}`} className="space-y-3 border-red/40">
      <div className="flex items-center gap-2">
        <Skull aria-hidden className="h-5 w-5 text-red" />
        <h2 className="text-base font-semibold text-ink">
          {from}<Arrow />{to}
        </h2>
        <Badge tone="red">Possessed</Badge>
      </div>
      <p className="text-sm text-muted">Topics: {line.topics.join(", ")}</p>
      {reasons.length > 0 && (
        <ul className="space-y-1" aria-label="Why it was quarantined">
          {reasons.map((r) => (
            <li key={r.code} className="flex items-start gap-2 text-sm text-ink">
              <Badge tone="red" data-reason={r.code}>
                {r.code}
              </Badge>
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {jurorNote && (
        <p className="text-sm text-muted" data-testid="juror-note">
          Juror note: {jurorNote}
        </p>
      )}
      {canRelease && (
        <Button variant="secondary" size="sm" onClick={() => onRelease(line.id)} aria-label={`Release ${from} to ${to}`}>
          Release
        </Button>
      )}
    </Card>
  );
}
