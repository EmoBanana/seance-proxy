"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import type { Jack } from "@/lib/types";

function useSave(fn: () => Promise<void>) {
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const run = async () => {
    setError(undefined);
    setSaved(false);
    try {
      await fn();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };
  return { error, saved, run };
}

const Msg = ({ error, saved }: { error: string | undefined; saved: boolean }) => (
  <>
    {error && (
      <p role="alert" className="mt-1 text-sm text-possessed-text">
        {error}
      </p>
    )}
    {saved && (
      <p role="status" className="mt-1 text-sm text-ecto">
        Saved.
      </p>
    )}
  </>
);

/** Optional template with {owner} and {question}. */
export function AccessLinkSection({ value, source, editable, onSave }: { value: string | null; source: "setting" | "env" | null; editable: boolean; onSave(v: string | null): Promise<void> }) {
  const [text, setText] = useState(value ?? "");
  const s = useSave(() => onSave(text.trim() === "" ? null : text.trim()));
  return (
    <div>
      <Label htmlFor="access-link">Access request link</Label>
      <p className="mb-2 text-xs text-muted">
        Optional. A link template with {"{owner}"} and {"{question}"}; refusals offer it as the proper route.
        {source === "env" && " Currently set by the server's environment."}
      </p>
      {editable ? (
        <div className="flex gap-2">
          <Input id="access-link" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://access.example.com/new?owner={owner}&question={question}" />
          <Button variant="secondary" onClick={s.run}>
            Save
          </Button>
        </div>
      ) : (
        <p id="access-link" className="break-all font-mono text-sm text-parchment" data-testid="access-link">
          {value ?? "Not set"}
        </p>
      )}
      <Msg error={s.error} saved={s.saved} />
    </div>
  );
}

/** Slack user ID → person. Manual IDs only. */
export function SlackMapSection({ mapping, people, onSave }: { mapping: Record<string, string>; people: Jack[]; onSave(next: Record<string, string>): Promise<void> }) {
  const [rows, setRows] = useState<[string, string][]>(Object.entries(mapping));
  const [id, setId] = useState("");
  const [jack, setJack] = useState(people[0]?.id ?? "");
  const s = useSave(() => onSave(Object.fromEntries(rows)));
  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-sm text-muted">No Slack users mapped yet.</p>}
      <ul className="space-y-1">
        {rows.map(([sid, j]) => (
          <li key={sid} className="flex items-center gap-3 text-sm">
            <span className="font-mono">{sid}</span>→<span>{people.find((p) => p.id === j)?.name ?? j}</span>
            <Button size="sm" variant="ghost" aria-label={`Remove ${sid}`} onClick={() => setRows(rows.filter(([x]) => x !== sid))}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = id.trim().toUpperCase();
          if (!/^[A-Z0-9]{2,20}$/.test(clean)) return;
          setRows([...rows.filter(([x]) => x !== clean), [clean, jack]]);
          setId("");
        }}
      >
        <div>
          <Label htmlFor="slack-id">Slack user ID</Label>
          <Input id="slack-id" value={id} onChange={(e) => setId(e.target.value)} placeholder="U0123ABCD" className="w-40" />
        </div>
        <div>
          <Label htmlFor="slack-jack">Person</Label>
          <Select id="slack-jack" value={jack} onChange={(e) => setJack(e.target.value)} className="w-40">
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Add
        </Button>
        <Button type="button" variant="primary" onClick={s.run}>
          Save mapping
        </Button>
      </form>
      <Msg error={s.error} saved={s.saved} />
    </div>
  );
}

/** Reset and Advance one week, behind the admin token. */
export function DemoControls({ onReset, onAdvance }: { onReset(token: string): Promise<void>; onAdvance(token: string): Promise<void> }) {
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<string>();
  const [error, setError] = useState<string>();
  const run = (label: string, fn: (t: string) => Promise<void>) => async () => {
    setError(undefined);
    setMsg(undefined);
    try {
      await fn(token);
      setMsg(`${label} done.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  };
  return (
    <div className="space-y-2">
      <div>
        <Label htmlFor="demo-token">Admin token</Label>
        <Input id="demo-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className="w-64" />
      </div>
      <div className="flex gap-2">
        <Button variant="danger" disabled={!token} onClick={run("Reset", onReset)}>
          Reset
        </Button>
        <Button variant="secondary" disabled={!token} onClick={run("Advance", onAdvance)}>
          Advance one week
        </Button>
      </div>
      {msg && (
        <p role="status" className="text-sm text-ecto">
          {msg}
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

/** A vault folder per team (local mode). */
export function VaultFolderEditor({ jack, folder, onSave }: { jack: string; folder: string; onSave(jack: string, folder: string): Promise<void> }) {
  const [text, setText] = useState(folder);
  const s = useSave(() => onSave(jack, text.trim()));
  return (
    <div className="mt-1">
      <div className="flex gap-2">
        <Input aria-label={`Vault folder for ${jack}`} value={text} onChange={(e) => setText(e.target.value)} className="max-w-md font-mono text-xs" />
        <Button size="sm" variant="secondary" onClick={s.run}>
          Save folder
        </Button>
      </div>
      <Msg error={s.error} saved={s.saved} />
    </div>
  );
}
