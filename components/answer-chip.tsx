import { Badge } from "@/components/ui/badge";

/** The delivered value, for example NO or QUOTE_RM12K. */
export function AnswerChip({ value }: { value: string }) {
  return (
    <Badge tone="teal" className="font-mono" data-testid="answer-chip">
      {value}
    </Badge>
  );
}
