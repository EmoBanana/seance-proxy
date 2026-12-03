"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import type { Seance } from "@/lib/seance-context";
import { navBadges } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { ModelChip } from "./model-chip";
import { Nav } from "./nav";
import { FamiliarChip, ModeBadge, SlackChip } from "./status-chips";
import { ViewerSwitch } from "./viewer-switch";
import { Wordmark } from "./wordmark";

export function SideMenu({ s, pathname }: { s: Pick<Seance, "mode" | "model" | "state" | "viewer" | "setViewer">; pathname: string }) {
  const onPlug = pathname === "/agents/new";
  return (
    <div className="flex flex-col gap-4 px-4 pb-5 pt-5 min-[820px]:gap-5 min-[820px]:pb-6 min-[820px]:pt-6 min-[820px]:sticky min-[820px]:top-0 min-[820px]:h-screen min-[820px]:overflow-y-auto">
      <Wordmark />
      <Link
        href="/agents/new"
        aria-current={onPlug ? "page" : undefined}
        className={cn(
          "flex min-h-12 items-center justify-center gap-2 rounded-full bg-brass-light text-[15px] font-bold text-card no-underline hover:bg-gilt hover:text-card",
          onPlug ? "shadow-[0_0_0_2px_#8BFFCB,0_0_20px_rgba(139,255,203,.35)]" : "shadow-[inset_0_-2px_0_rgba(0,0,0,.25),0_0_0_1px_#F4D58D]",
        )}
      >
        <Plus aria-hidden className="h-4 w-4" strokeWidth={2.6} />
        Plug in an agent
      </Link>
      <Nav pathname={pathname} badges={navBadges(s.state)} />
      <div className="mt-auto flex flex-col gap-3.5 border-t max-[819px]:mt-0 border-[#2E1F15] px-1 pt-4">
        <ul aria-label="Exchange status" className="m-0 flex list-none flex-col gap-2 p-0">
          <ModelChip model={s.model} />
          <SlackChip mode={s.mode} online={s.state?.status.slack.online} />
          <FamiliarChip familiar={s.state?.status.familiar} />
        </ul>
        <ViewerSwitch mode={s.mode} viewer={s.viewer} onChange={s.setViewer} />
        <ModeBadge mode={s.mode} />
      </div>
    </div>
  );
}
