import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A numbered builder section: a brass ring with the step number and an engraved title. */
export function Step({ n, title, children, id }: { n: number; title: string; children: ReactNode; id?: string }) {
  const key = id ?? `s${n}`;
  return (
    <section aria-labelledby={key} className="scroll-mt-6 flex flex-col gap-2.5 rounded-[14px] border border-line bg-card px-4 py-3.5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full border border-brass font-display text-sm text-gilt">
          {n}
        </span>
        <h2 id={key} className="engraved m-0 text-base">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

export const Field = ({ label, children, className, error }: { label: string; children: ReactNode; className?: string; error?: string | undefined }) => (
  <div className={cn("flex min-w-[200px] flex-[1_1_200px] flex-col gap-1", className)}>
    <label className="flex flex-col gap-1 text-xs font-semibold text-body">
      {label}
      {children}
    </label>
    {error && <p className="m-0 text-xs font-normal text-possessed-text">{error}</p>}
  </div>
);

export const FIELD = "h-9 w-full rounded-lg border border-ink-brown bg-soot px-3 text-sm text-parchment placeholder:text-faint";
export const TYPED = `${FIELD} font-typewriter`;

export const P = ({ children }: { children: ReactNode }) => <p className="m-0 text-[13px] leading-relaxed text-body">{children}</p>;

export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 text-xs leading-relaxed text-muted">{children}</p>;
}
