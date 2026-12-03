import { trimBits } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface BitsBarProps {
  /** Server strings: "9.41" and "12.00". */
  bitsLeft: string;
  budgetBits: string;
  bitsLeftMillibits: number;
  budgetMillibits: number;
  label?: string;
}

/** Bits left this week: a bar and "9.41 of 12". */
export function BitsBar({ bitsLeft, budgetBits, bitsLeftMillibits, budgetMillibits, label = "Bits left this week" }: BitsBarProps) {
  const pct = budgetMillibits > 0 ? Math.max(0, Math.min(100, (bitsLeftMillibits / budgetMillibits) * 100)) : 0;
  const text = `${trimBits(bitsLeft)} of ${trimBits(budgetBits)}`;
  const tone = bitsLeftMillibits <= 0 ? "bg-dead" : pct <= 25 ? "bg-amber" : "bg-ecto";
  return (
    <div className="min-w-32">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={budgetMillibits}
        aria-valuenow={Math.min(bitsLeftMillibits, budgetMillibits)}
        aria-valuetext={`${text} bits`}
        className="h-2.5 overflow-hidden rounded-full border border-line-strong bg-soot"
      >
        <div data-testid="bits-fill" className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted">{text}</p>
    </div>
  );
}
