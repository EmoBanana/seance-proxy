import { Plug, Ghost } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Mode } from "@/lib/types";

/** Slack: connected when a heartbeat arrived in the last 60 s. Hidden in sandbox. */
export function SlackChip({ mode, online }: { mode: Mode | undefined; online: boolean | undefined }) {
  if (mode !== "local") return null;
  return (
    <Badge tone={online ? "teal" : "muted"} data-testid="slack-chip">
      <Plug aria-hidden className="h-3 w-3" />
      Slack · {online ? "connected" : "not connected"}
    </Badge>
  );
}

/** Familiar: online when it polled in the last 60 s. */
export function FamiliarChip({ familiar }: { familiar: Record<string, boolean> | undefined }) {
  const online = Object.values(familiar ?? {}).some(Boolean);
  return (
    <Badge tone={online ? "teal" : "muted"} data-testid="familiar-chip">
      <Ghost aria-hidden className="h-3 w-3" />
      Familiar · {online ? "online" : "offline"}
    </Badge>
  );
}

export function ModeBadge({ mode }: { mode: Mode | undefined }) {
  if (!mode) return null;
  return (
    <Badge tone="slate" data-testid="mode-badge">
      {mode === "local" ? "Local" : "Sandbox"}
    </Badge>
  );
}
