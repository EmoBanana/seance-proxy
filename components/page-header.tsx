import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Eyebrow ("The Crypt · quarantine"), the breathing h1 in Limelight and at most one sentence. `actions` sits on the right of the same row. */
export function PageHeader({ eyebrow, title, intro, actions, red }: { eyebrow: string; title: string; intro?: string; actions?: ReactNode; red?: boolean }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className={cn("page-title", red ? "sp-breathe-red" : "sp-breathe")}>{title}</h1>
        {intro && <p className="m-0 max-w-[640px] text-base leading-relaxed text-body">{intro}</p>}
      </div>
      {actions}
    </header>
  );
}
