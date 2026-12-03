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
    <div className="space-y-3">
      {model ? (
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt className="text-muted">Provider</dt>
          <dd data-testid="provider" data-provider-id className="text-xs text-muted">
            {model.provider}
          </dd>
          <dt className="text-muted">Model</dt>
          <dd data-testid="model-names" data-provider-id className="text-xs text-muted">
            {model.model}
            {model.fallbackModel ? `, fallback ${model.fallbackModel}` : ""}
          </dd>
          <dt className="text-muted">Status</dt>
          <dd>{model.status}</dd>
          {quotaLeftToday !== undefined && (
            <>
              <dt className="text-muted">Quota left today</dt>
              <dd data-testid="quota-left">{quotaLeftToday}</dd>
            </>
          )}
        </dl>
      ) : (
        <p className="text-sm text-muted">Checking the model…</p>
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
