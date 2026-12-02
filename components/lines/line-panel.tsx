"use client";
import { Arrowed } from "@/components/arrowed";
import { BitsBar } from "@/components/bits-bar";
import { StatusChip } from "@/components/status-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { nameOf } from "@/lib/format";
import type { Jack, LineView } from "@/lib/types";

export function LinePanel({ line, jacks, owns, onClose, onRelease, onDismiss }: { line: LineView | null; jacks: readonly Jack[] | undefined; owns: readonly string[]; onClose(id: string): void; onRelease(id: string): void; onDismiss(): void }) {
  const from = line ? nameOf(jacks, line.from) : "";
  const to = line ? nameOf(jacks, line.to) : "";
  return (
    <Sheet open={line !== null} onOpenChange={(o) => !o && onDismiss()}>
      {line && (
        <SheetContent title={<Arrowed text={`${from} → ${to}`} />} description="Line details">
          <div className="space-y-4 text-sm">
            <StatusChip status={line.status} />
            <section>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Topics</h3>
              <p>{line.topics.join(", ")}</p>
            </section>
            <section>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Allowed answers</h3>
              <div className="flex flex-wrap gap-1">
                {line.allowedAnswers.map((a) => (
                  <Badge key={a} className="font-mono">
                    {a}
                  </Badge>
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Bits left this week</h3>
              <BitsBar bitsLeft={line.bitsLeft} budgetBits={line.budgetBits} bitsLeftMillibits={line.bitsLeftMillibits} budgetMillibits={line.budgetMillibits} />
            </section>
            <p>Ask before answering: {line.askFirst ? "on" : "off"}</p>
            {line.reason && <p className="italic text-muted">“{line.reason}”</p>}
            {line.possession && line.possession.reasons.length > 0 && <p className="text-red">Quarantined: see the crypt for why.</p>}
            {owns.includes(line.to) && (
              <div className="flex gap-2">
                {line.status === "POSSESSED" && (
                  <Button onClick={() => onRelease(line.id)} variant="secondary">
                    Release
                  </Button>
                )}
                {line.status !== "CLOSED" && (
                  <Button onClick={() => onClose(line.id)} variant="ghost">
                    Close
                  </Button>
                )}
              </div>
            )}
          </div>
        </SheetContent>
      )}
    </Sheet>
  );
}
