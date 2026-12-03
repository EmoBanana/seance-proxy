"use client";
import { Lock, LockOpen } from "lucide-react";
import { Arrow, Arrowed } from "@/components/arrowed";
import { BitsBar } from "@/components/bits-bar";
import { StatusChip } from "@/components/status-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, Td, Th } from "@/components/ui/table";
import { nameOf } from "@/lib/format";
import type { Jack, LineView } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface LinesTableProps {
  lines: LineView[];
  jacks: readonly Jack[] | undefined;
  owns: readonly string[];
  /** Column headings are shown once in a directory; later tables keep them for screen readers only. */
  showHead?: boolean;
  emptyText?: string;
  onOpen(line: LineView): void;
  onClose(id: string): void;
  onRelease(id: string): void;
}

const COLS = ["w-[19%]", "w-[21%]", "w-[19%]", "w-[11%]", "w-[10%]", "w-[20%]"];

export function LinesTable({ lines, jacks, owns, showHead = true, emptyText = "No lines yet. Number, please?", onOpen, onClose, onRelease }: LinesTableProps) {
  if (lines.length === 0) return <p className="m-0 text-sm text-body">{emptyText}</p>;
  return (
    <Table aria-label="Lines" className="min-w-[760px] table-fixed">
      <thead className={cn(!showHead && "sr-only")}>
        <tr>
          {["Route", "Allowed answers", "Bits left", "Status", "Ask first", "Actions"].map((h, i) => (
            <Th key={h} className={cn(COLS[i], "whitespace-nowrap")}>
              {h === "Route" ? <Arrowed text="From → To" /> : h}
            </Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const mine = owns.includes(l.to);
          const from = nameOf(jacks, l.from);
          const to = nameOf(jacks, l.to);
          return (
            <tr key={l.id} data-testid="line-row" data-line={l.id}>
              <Td>
                <button type="button" onClick={() => onOpen(l)} aria-label={`Open line panel: ${from} to ${to}`} className="min-h-11 whitespace-nowrap text-left text-[15px] font-semibold text-parchment hover:text-gilt">
                  {from}
                  <Arrow />
                  {to}
                </button>
                <p className="m-0 text-xs text-muted">{l.topics.join(", ")}</p>
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {l.allowedAnswers.map((a) => (
                    <Badge key={a} className="font-typewriter font-normal">
                      {a}
                    </Badge>
                  ))}
                </div>
              </Td>
              <Td>
                <BitsBar bitsLeft={l.bitsLeft} budgetBits={l.budgetBits} bitsLeftMillibits={l.bitsLeftMillibits} budgetMillibits={l.budgetMillibits} label={`Bits left, ${from} to ${to}`} />
              </Td>
              <Td>
                <StatusChip status={l.status} />
              </Td>
              <Td>{l.askFirst ? <Lock aria-label="Ask first: on" role="img" className="h-4 w-4 text-amber" /> : <LockOpen aria-label="Ask first: off" role="img" className="h-4 w-4 text-muted" />}</Td>
              <Td>
                <div className="flex flex-wrap gap-2">
                  {mine && l.status === "POSSESSED" && (
                    <Button size="sm" variant="approve" onClick={() => onRelease(l.id)} aria-label={`Release ${from} to ${to}`}>
                      Release
                    </Button>
                  )}
                  {mine && l.status !== "CLOSED" && (
                    <Button size="sm" variant="ghost" onClick={() => onClose(l.id)} aria-label={`Close ${from} to ${to}`}>
                      Close
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
