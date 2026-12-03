"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSeance } from "@/lib/seance-context";
import { Atmosphere } from "./atmosphere";
import { SandboxBanner } from "./sandbox-banner";
import { SideMenu } from "./side-menu";

export function Shell({ children }: { children: ReactNode }) {
  const s = useSeance();
  const pathname = usePathname() ?? "/";
  const exhausted = s.model?.quotaExhausted === true || s.state?.status.quotaLeftToday === 0;
  return (
    <TooltipProvider>
      <Atmosphere />
      <div className="relative z-10 flex min-h-screen flex-col min-[820px]:flex-row">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-brass-light focus:px-3 focus:py-1 focus:text-card">
          Skip to content
        </a>
        <aside className="w-full shrink-0 border-b border-line bg-nav min-[820px]:w-[264px] min-[820px]:border-b-0 min-[820px]:border-r">
          <SideMenu s={s} pathname={pathname} />
        </aside>
        <main id="main" className="min-w-0 flex-1 px-[clamp(20px,4vw,56px)] pb-[72px] pt-9">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-7">
            {s.mode === "sandbox" && <SandboxBanner quotaExhausted={exhausted} />}
            {s.unreachable && (
              <div role="status" data-testid="unreachable" className="rounded-xl border border-amber/60 bg-amber-soft px-4 py-2 text-[13px] text-amber">
                Switchboard unreachable. Retrying…
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
