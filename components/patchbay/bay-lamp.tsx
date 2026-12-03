import type { Lamp } from "@/lib/patchbay";
import { cn } from "@/lib/utils";

const COLOR: Record<Lamp, string> = {
  live: "bg-ecto shadow-[0_0_8px_#8BFFCB]",
  waiting: "bg-amber shadow-[0_0_8px_#FFB547]",
  possessed: "bg-possessed shadow-[0_0_8px_#FF5A6A]",
  none: "bg-[#5A4635]",
};

/** A lamp on a nameplate: the worst status of its lines. It flickers only when something waits (slowly) or a call rings (fast). */
export function BayLamp({ lamp, ringing, className }: { lamp: Lamp; ringing?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-lamp={lamp}
      data-ringing={ringing ? "true" : undefined}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", COLOR[lamp], ringing ? "sp-flicker-fast" : lamp === "waiting" ? "sp-flicker" : "", className)}
    />
  );
}
