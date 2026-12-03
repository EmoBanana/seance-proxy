import type { ReactNode } from "react";

/** Eyebrow (the plain page name), the h1 in Limelight and at most one sentence. `actions` sits on the right of the same row. */
export function PageHeader({ eyebrow, title, intro, actions }: { eyebrow: string; title: string; intro?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-2.5">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="page-title">{title}</h1>
        {intro && <p className="m-0 max-w-[640px] text-base leading-relaxed text-body">{intro}</p>}
      </div>
      {actions}
    </header>
  );
}
