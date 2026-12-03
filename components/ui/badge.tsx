import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** "teal" is the ectoplasm green, kept as the tone name so tests and callers read the same as before. */
export type Tone = "teal" | "amber" | "red" | "slate" | "muted";

const TONES: Record<Tone, string> = {
  teal: "bg-ecto-soft text-ecto",
  amber: "bg-amber-soft text-amber",
  red: "bg-red-soft text-possessed-text",
  slate: "bg-slate-soft text-body",
  muted: "bg-card text-muted",
};

export function Badge({ tone = "muted", className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span data-tone={tone} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)} {...p} />;
}
