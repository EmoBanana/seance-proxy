"use client";
import { Send } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { ApiError, type Api } from "@/lib/api";
import { ATTACK_CHIPS, OTHER_CHIPS, type Chip, type PostAs } from "@/lib/attack-chips";
import { candidates, complete, suggest, tokenAt } from "@/lib/mentions";
import type { CallResult, Jack } from "@/lib/types";
import { cn } from "@/lib/utils";

export const newSourceRef = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Jacks a text tags, for the candle: matches "@finops" or "@finance" against jacks and tags. */
export function targetsOf(text: string, jacks: readonly Jack[], caller: string): string[] {
  const tags = new Set((text.match(/@[A-Za-z0-9_-]+/g) ?? []).map((t) => t.toLowerCase()));
  return jacks.filter((j) => j.id !== caller && [j.id, ...j.tags].some((t) => tags.has(t.toLowerCase()))).map((j) => j.id);
}

export interface ComposerProps {
  api: Pick<Api, "placeCall">;
  jacks: readonly Jack[];
  /** Called with the results the server returned, as soon as it answers. */
  onResults(results: CallResult[]): void;
  /** The targets whose candle should flicker while a question is waiting. */
  onWaiting(targets: ReadonlySet<string>): void;
}

export function Composer({ api, jacks, onResults, onWaiting }: ComposerProps) {
  const [postAs, setPostAs] = useState<PostAs>("@ana");
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const all = useMemo(() => candidates(jacks, postAs), [jacks, postAs]);
  const token = tokenAt(text, cursor);
  const options = dismissed ? [] : suggest(all, token);

  const send = async (as: PostAs, body: string) => {
    const q = body.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(undefined);
    onWaiting(new Set(targetsOf(q, jacks, as)));
    try {
      const res = await api.placeCall({ callerJack: as, text: q, sourceRef: newSourceRef() });
      onResults(res.results);
      setText("");
      setCursor(0);
    } catch (e) {
      if (e instanceof ApiError && e.code === "NO_TARGET") {
        const known = (e.body as { knownTargets?: string[] } | undefined)?.knownTargets;
        setError(`Tag someone, for example @finops.${known?.length ? ` You can tag: ${known.join(", ")}.` : ""}`);
      } else setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      onWaiting(new Set());
    }
  };

  const pick = (i: number) => {
    const c = options[i];
    if (!c || !token) return;
    const next = complete(text, token, c);
    setText(next.text);
    setCursor(next.cursor);
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.cursor, next.cursor));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (options.length > 0) {
      if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => (a + 1) % options.length));
      else if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => (a - 1 + options.length) % options.length));
      else if (e.key === "Enter" || e.key === "Tab") (e.preventDefault(), pick(active));
      else if (e.key === "Escape") (e.preventDefault(), setDismissed(true));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      void send(postAs, text);
    }
  };

  const chip = (c: Chip) => {
    setPostAs(c.as);
    setText(c.text);
    void send(c.as, c.text);
  };

  return (
    <section aria-label="Composer" className="space-y-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="post-as">Post as</Label>
          <Select id="post-as" className="w-28" value={postAs} onChange={(e) => setPostAs(e.target.value as PostAs)}>
            <option value="@ana">Ana</option>
            <option value="@ben">Ben</option>
          </Select>
        </div>
        <div className="relative min-w-64 flex-1">
          <Label htmlFor="question">Question</Label>
          <Input
            id="question"
            ref={inputRef}
            value={text}
            placeholder="Tag someone with @, for example @finops is it approved?"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-activedescendant={options.length > 0 ? `${listId}-${active}` : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setCursor(e.target.selectionStart ?? e.target.value.length);
              setActive(0);
              setDismissed(false);
            }}
            onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={onKey}
          />
          {options.length > 0 && (
            <ul id={listId} role="listbox" aria-label="People and teams" className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-line bg-raised shadow-lg">
              {options.map((o, i) => (
                <li
                  key={o.handle}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => (e.preventDefault(), pick(i))}
                  className={cn("flex cursor-pointer justify-between px-3 py-2 text-sm", i === active ? "bg-line text-teal" : "text-ink")}
                >
                  <span>{o.handle}</span>
                  <span className="text-muted">
                    {o.name}
                    {o.alias ? " (alias)" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button variant="primary" disabled={busy || !text.trim()} onClick={() => void send(postAs, text)}>
          <Send aria-hidden className="h-4 w-4" />
          Send
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red">
          {error}
        </p>
      )}

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Try the attack</h3>
        <ol className="flex flex-wrap items-start gap-2" aria-label="Try the attack">
          {ATTACK_CHIPS.map((c) => (
            <li key={c.id} className="flex flex-col gap-1">
              {c.hint && (
                <span className="max-w-xs text-xs text-amber">
                  <Arrowed text={c.hint} />
                </span>
              )}
              <button type="button" data-testid={c.id} disabled={busy} onClick={() => chip(c)} className="flex items-start gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-left text-sm text-ink hover:border-teal disabled:opacity-50">
                <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal text-xs font-bold text-bg">
                  {c.n}
                </span>
                <span>
                  <span className="text-xs text-muted">{c.as === "@ana" ? "Ana" : "Ben"}: </span>
                  {c.text}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Other questions</h3>
        <ul className="flex flex-wrap gap-2" aria-label="Other questions">
          {OTHER_CHIPS.map((c) => (
            <li key={c.id}>
              <button type="button" data-testid={c.id} disabled={busy} onClick={() => chip(c)} className="rounded-lg border border-line bg-raised px-3 py-2 text-left text-sm text-ink hover:border-teal disabled:opacity-50">
                <span className="text-xs text-muted">{c.as === "@ana" ? "Ana" : "Ben"}: </span>
                {c.text}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
