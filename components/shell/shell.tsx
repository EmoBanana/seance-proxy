"use client";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSeance } from "@/lib/seance-context";
import { Nav } from "./nav";
import { SandboxBanner } from "./sandbox-banner";
import { TopBar } from "./top-bar";

export function Shell({ children }: { children: ReactNode }) {
  const s = useSeance();
  const pathname = usePathname() ?? "/";
  const exhausted = s.model?.quotaExhausted === true || s.state?.status.quotaLeftToday === 0;
  return (
    <TooltipProvider>
      <div className="relative z-10 flex min-h-screen flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-teal focus:px-3 focus:py-1 focus:text-bg">
          Skip to content
        </a>
        <TopBar s={s} />
        {s.mode === "sandbox" && <SandboxBanner quotaExhausted={exhausted} />}
        {s.unreachable && (
          <div role="status" data-testid="unreachable" className="border-b border-line bg-amber-soft px-6 py-2 text-xs text-amber">
            Switchboard unreachable. Retrying…
          </div>
        )}
        <div className="flex flex-1">
          <aside className="w-52 shrink-0 border-r border-line bg-surface p-4">
            <Nav pathname={pathname} />
          </aside>
          <main id="main" className="min-w-0 flex-1 p-6">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
