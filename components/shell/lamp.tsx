import type { ReactNode } from "react";
import type { Tone } from "@/components/ui/badge";

const LAMP: Record<Tone, string> = {
  teal: "bg-ecto shadow-[0_0_8px_#8BFFCB]",
  amber: "bg-amber shadow-[0_0_8px_#FFB547]",
  red: "bg-possessed shadow-[0_0_8px_#FF5A6A]",
  slate: "bg-dead",
  muted: "bg-[#5A4635]",
};

/** One line of the status list in the side menu: a lamp and a sentence. */
export function StatusLamp({ tone, testId, title, children }: { tone: Tone; testId: string; title?: string; children: ReactNode }) {
  return (
    <li data-testid={testId} data-tone={tone} title={title} className="flex items-center gap-2.5 text-xs text-muted">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${LAMP[tone]}`} />
      <span>{children}</span>
    </li>
  );
}
