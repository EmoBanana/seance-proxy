/** The delivered value, for example NO or QUOTE_RM12K, typed on the slip. */
export function AnswerChip({ value }: { value: string }) {
  return (
    <span data-testid="answer-chip" className="inline-flex items-center rounded bg-ink px-2.5 py-1 font-typewriter text-[15px] tracking-wide text-gilt">
      {value}
    </span>
  );
}
