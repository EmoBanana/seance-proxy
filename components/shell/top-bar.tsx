"use client";
import type { Seance } from "@/lib/seance-context";
import { ModelChip } from "./model-chip";
import { FamiliarChip, ModeBadge, SlackChip } from "./status-chips";
import { ViewerSwitch } from "./viewer-switch";

export function TopBar({ s }: { s: Pick<Seance, "mode" | "model" | "state" | "viewer" | "setViewer"> }) {
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-surface px-6 py-3">
      <span className="display text-2xl tracking-wide text-ink">Séance Proxy</span>
      <div className="flex flex-wrap items-center gap-2" aria-label="Status">
        <ModelChip model={s.model} />
        <SlackChip mode={s.mode} online={s.state?.status.slack.online} />
        <FamiliarChip familiar={s.state?.status.familiar} />
        <ModeBadge mode={s.mode} />
      </div>
      <div className="ml-auto">
        <ViewerSwitch mode={s.mode} viewer={s.viewer} onChange={s.setViewer} />
      </div>
    </header>
  );
}
