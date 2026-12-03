import { cn } from "@/lib/utils";

/** FLOOR or PROBE: on parchment (a slip) in red ink, on stone or walnut as a red chip. */
export function ReasonBadge({ code, paper }: { code: string; paper?: boolean }) {
  return (
    <span
      data-reason={code}
      className={cn("inline-flex items-center rounded px-2 py-0.5 text-xs font-bold tracking-wide", paper ? "border-2 border-ink-red font-typewriter font-normal text-ink-red" : "bg-red-soft text-possessed-text ring-1 ring-possessed")}
    >
      {code}
    </span>
  );
}
