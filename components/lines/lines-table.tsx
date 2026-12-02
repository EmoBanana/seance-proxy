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

export interface LinesTableProps {
  lines: LineView[];
  jacks: readonly Jack[] | undefined;
  owns: readonly string[];
  onOpen(line: LineView): void;
  onClose(id: string): void;
  onRelease(id: string): void;
}

export function LinesTable({ lines, jacks, owns, onOpen, onClose, onRelease }: LinesTableProps) {
  if (lines.length === 0) return <p className="text-sm text-muted">No lines yet. Number, please?</p>;
  return (
    <Table aria-label="Lines">
      <thead>
        <tr>
          <Th className="whitespace-nowrap">
            <Arrowed text="From → To" />
          </Th>
          <Th>Topics</Th>
          <Th>Allowed answers</Th>
          <Th>Bits left</Th>
          <Th>Status</Th>
          <Th>Ask first</Th>
          <Th>Actions</Th>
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
                <button type="button" onClick={() => onOpen(l)} aria-label={`Open line panel: ${from} to ${to}`} className="whitespace-nowrap text-left font-medium text-ink hover:text-teal">
                  {from}<Arrow />{to}
                </button>
              </Td>
              <Td className="text-muted">{l.topics.join(", ")}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {l.allowedAnswers.map((a) => (
                    <Badge key={a} className="font-mono">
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
              <Td>
                {l.askFirst ? <Lock aria-label="Ask first: on" role="img" className="h-4 w-4 text-amber" /> : <LockOpen aria-label="Ask first: off" role="img" className="h-4 w-4 text-muted" />}
              </Td>
              <Td>
                <div className="flex gap-2">
                  {mine && l.status === "POSSESSED" && (
                    <Button size="sm" variant="secondary" onClick={() => onRelease(l.id)} aria-label={`Release ${from} to ${to}`}>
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
