"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import type { Seance } from "@/lib/seance-context";
import { navBadges } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Nav } from "./nav";
import { ViewerSwitch } from "./viewer-switch";
import { Wordmark } from "./wordmark";

export function SideMenu({ s, pathname }: { s: Pick<Seance, "mode" | "state" | "viewer" | "setViewer">; pathname: string }) {
  const onPlug = pathname === "/agents/new";
  return (
    <div className="flex flex-col gap-3.5 px-3 pb-4 pt-[22px] max-[819px]:gap-3 max-[819px]:px-4 max-[819px]:pt-4 min-[820px]:sticky min-[820px]:top-0 min-[820px]:h-screen min-[820px]:overflow-y-auto">
      <div className="flex items-center justify-between gap-3 min-[820px]:contents">
      <Wordmark />
      <Link
        href="/agents/new"
        aria-current={onPlug ? "page" : undefined}
        className={cn(
          "flex min-h-9 items-center justify-center gap-[7px] whitespace-nowrap rounded-full max-[819px]:gap-1 max-[819px]:px-3 min-[820px]:w-full bg-brass-light text-[13px] font-bold text-card no-underline hover:bg-gilt hover:text-card",
          onPlug ? "shadow-[0_0_0_2px_#8BFFCB]" : "shadow-[inset_0_-2px_0_rgba(0,0,0,.25),0_0_0_1px_#F4D58D]",
        )}
      >
        <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
        Plug in an agent
      </Link>
      </div>
      <Nav pathname={pathname} badges={navBadges(s.state)} />
      <div className="mt-auto border-t border-[#2E1F15] pt-3.5 max-[819px]:mt-0 max-[819px]:border-t-0 max-[819px]:pt-0">
        <ViewerSwitch mode={s.mode} jacks={s.state?.jacks} viewer={s.viewer} onChange={s.setViewer} />
      </div>
    </div>
  );
}
