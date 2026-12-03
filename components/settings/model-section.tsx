"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { ModelView } from "@/lib/types";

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
        <dl className="m-0 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
          <div className="flex gap-1">
            <dt>Provider</dt>
            <dd data-testid="provider" data-provider-id className="m-0 text-xs text-muted">
              {model.provider}
            </dd>
          </div>
          <div className="flex gap-1">
            <dt>Model</dt>
            <dd data-testid="model-names" data-provider-id className="m-0 text-xs text-muted">
              {model.model}
              {model.fallbackModel ? `, fallback ${model.fallbackModel}` : ""}
            </dd>
          </div>
          <div className="flex gap-1">
            <dt>Status</dt>
            <dd className="m-0">{model.status}</dd>
          </div>
          {quotaLeftToday !== undefined && (
            <div className="flex gap-1">
              <dt>Quota left today</dt>
              <dd data-testid="quota-left" className="m-0">
                {quotaLeftToday}
              </dd>
            </div>
          )}
        </dl>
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
