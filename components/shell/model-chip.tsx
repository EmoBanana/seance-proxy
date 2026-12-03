import type { ReactNode } from "react";
import type { ModelView } from "@/lib/types";
import { StatusLamp } from "./lamp";

const L = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-parchment">{children}</strong>;

/** Spirit model: the name when it answers, amber "Rules" when no provider is set or the daily quota is used up. */
export function ModelChip({ model }: { model: ModelView | undefined }) {
  if (!model) {
    return (
      <StatusLamp tone="muted" testId="model-chip">
        <L>Spirit model</L> · checking…
      </StatusLamp>
    );
  }
  if (model.provider === "rules" || model.quotaExhausted || model.status === "rules") {
    return (
      <StatusLamp tone="amber" testId="model-chip" title="Answering with rules: no model provider, or today's quota is used up.">
        <L>Spirit model</L> · Rules
      </StatusLamp>
    );
  }
  if (model.status === "ok") {
    return (
      <StatusLamp tone="teal" testId="model-chip">
        <L>Spirit model</L> · {model.model}
      </StatusLamp>
    );
  }
  return (
    <StatusLamp tone="muted" testId="model-chip">
      <L>Spirit model</L> · {model.model} · {model.status === "down" ? "not answering" : "not called yet"}
    </StatusLamp>
  );
}
