import { Cpu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ModelView } from "@/lib/types";

/** Model: the name when it answers, amber "Rules" when no provider is set or the daily quota is used up. */
export function ModelChip({ model }: { model: ModelView | undefined }) {
  if (!model) return <Badge tone="muted" data-testid="model-chip"><Cpu aria-hidden className="h-3 w-3" />Model · checking…</Badge>;
  if (model.provider === "rules" || model.quotaExhausted || model.status === "rules") {
    return (
      <Badge tone="amber" data-testid="model-chip" title="Answering with rules: no model provider, or today's quota is used up.">
        <Cpu aria-hidden className="h-3 w-3" />
        Model · Rules
      </Badge>
    );
  }
  if (model.status === "ok") {
    return (
      <Badge tone="teal" data-testid="model-chip" title="The model is answering.">
        <Cpu aria-hidden className="h-3 w-3" />
        Model · {model.model}
      </Badge>
    );
  }
  return (
    <Badge tone="muted" data-testid="model-chip" title={model.status === "down" ? "The model did not answer last time." : "The model has not been called yet."}>
      <Cpu aria-hidden className="h-3 w-3" />
      Model · {model.model} · {model.status === "down" ? "not answering" : "not called yet"}
    </Badge>
  );
}
