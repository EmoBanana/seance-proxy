"use client";
import { dialPosition } from "./model-dial";
import type { ModelView } from "@/lib/types";

/** One plain line for the model status. Rules when no model answers or today's quota is used up. */
export function modelLine(m: ModelView): string {
  if (dialPosition(m).key === "rules") return "Answers come from rules";
  return `${m.provider === "ollama" ? "Local model" : "Hosted model"} · ${m.model} · ${m.status === "down" ? "offline" : "ready"}`;
}

/** The model status: one plain line, and the quota left in the sandbox. Testing the model lives under Advanced, next to the admin token. */
export function ModelSection({ model, quotaLeftToday }: { model: ModelView | undefined; quotaLeftToday?: number }) {
  if (!model) return <p className="m-0 text-xs text-muted">Checking the model…</p>;
  return (
    <div className="flex flex-col gap-3">
      <p data-testid="provider" data-provider-id className="m-0 text-xs text-muted">
        {modelLine(model)}
      </p>
      {quotaLeftToday !== undefined && (
        <p className="m-0 text-xs text-muted">
          Quota left today: <span data-testid="quota-left">{quotaLeftToday}</span>
        </p>
      )}
    </div>
  );
}
