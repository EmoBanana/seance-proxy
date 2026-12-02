import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type Tone = "teal" | "amber" | "red" | "slate" | "muted";

const TONES: Record<Tone, string> = {
  teal: "bg-teal-soft text-teal",
  amber: "bg-amber-soft text-amber",
  red: "bg-red-soft text-red",
  slate: "bg-slate-soft text-ink",
  muted: "bg-raised text-muted",
};

export function Badge({ tone = "muted", className, ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span data-tone={tone} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone], className)} {...p} />;
}
