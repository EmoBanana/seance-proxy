"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { dialPosition } from "./model-dial";
import type { ModelView } from "@/lib/types";

/** One plain line for the model status. Rules when no model answers or today's quota is used up. */
export function modelLine(m: ModelView): string {
  if (dialPosition(m).key === "rules") return "Answers come from rules";
  return `${m.provider === "ollama" ? "Local model" : "Hosted model"} · ${m.model} · ${m.status === "down" ? "offline" : "ready"}`;
}

/** The admin token is kept in component state only: never stored, never put in the URL. */
export function ModelSection({ model, quotaLeftToday, onTest }: { model: ModelView | undefined; quotaLeftToday?: number; onTest(token: string): Promise<{ reply: string; latencyMs: number; model: string }> }) {
  const [token, setToken] = useState("");
  const [out, setOut] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const test = async () => {
    setBusy(true);
    setError(undefined);
    setOut(undefined);
    try {
      const r = await onTest(token);
      setOut(`${r.reply} · ${r.latencyMs} ms · ${r.model}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      {model ? (
        <>
          <p data-testid="provider" data-provider-id className="m-0 text-xs text-muted">
            {modelLine(model)}
          </p>
          {quotaLeftToday !== undefined && (
            <p className="m-0 text-xs text-muted">
              Quota left today: <span data-testid="quota-left">{quotaLeftToday}</span>
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-muted">Checking the model…</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="admin-token">Admin token</Label>
          <Input id="admin-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className="w-64" />
        </div>
        <Button variant="secondary" disabled={busy || !token} onClick={test}>
          Test model
        </Button>
      </div>
      {out && (
        <p className="text-sm text-ecto" data-testid="model-test-result">
          {out}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-possessed-text">
          {error}
        </p>
      )}
    </div>
  );
}
