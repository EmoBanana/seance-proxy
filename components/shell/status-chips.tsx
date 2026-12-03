import type { Mode } from "@/lib/types";
import { StatusLamp } from "./lamp";

/** Slack: connected when a heartbeat arrived in the last 60 s. Hidden in sandbox. */
export function SlackChip({ mode, online }: { mode: Mode | undefined; online: boolean | undefined }) {
  if (mode !== "local") return null;
  return (
    <StatusLamp tone={online ? "teal" : "muted"} testId="slack-chip">
      <strong className="font-semibold text-parchment">Slack</strong> · {online ? "connected" : "not connected"}
    </StatusLamp>
  );
}

/** Familiar: online when it polled in the last 60 s. */
export function FamiliarChip({ familiar }: { familiar: Record<string, boolean> | undefined }) {
  const online = Object.values(familiar ?? {}).some(Boolean);
  return (
    <StatusLamp tone={online ? "teal" : "muted"} testId="familiar-chip">
      <strong className="font-semibold text-parchment">Familiar</strong> · {online ? "online" : "offline"}
    </StatusLamp>
  );
}

export function ModeBadge({ mode }: { mode: Mode | undefined }) {
  if (!mode) return null;
  return (
    <span data-testid="mode-badge" data-tone={mode === "local" ? "teal" : "amber"} className="self-start rounded-full border border-brass-light px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-brass-light">
      {mode === "local" ? "Local" : "Sandbox · sample data"}
    </span>
  );
}
