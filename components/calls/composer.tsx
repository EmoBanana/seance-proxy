"use client";
import { Check, Phone } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Arrowed } from "@/components/arrowed";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { ApiError, type Api } from "@/lib/api";
import { ATTACK_CHIPS, OTHER_CHIPS, type Chip, type ChipTone, type PostAs } from "@/lib/attack-chips";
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
  onWaiting?(targets: ReadonlySet<string>): void;
}

export function Composer({ api, jacks, onResults, onWaiting }: ComposerProps) {
  const [postAs, setPostAs] = useState<PostAs>("@ana");
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [rung, setRung] = useState<ReadonlySet<string>>(new Set());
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
    onWaiting?.(new Set(targetsOf(q, jacks, as)));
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
      onWaiting?.(new Set());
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
    setRung((cur) => new Set(cur).add(c.id));
    setPostAs(c.as);
    setText(c.text);
    void send(c.as, c.text);
  };

  const calling = postAs === "@ana" ? "Ana" : "Ben";
  return (
    <section aria-labelledby="compose-title" className="walnut flex flex-col gap-2.5 rounded-2xl p-3.5 shadow-[0_30px_60px_rgba(0,0,0,.5)]">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h2 id="compose-title" className="plate">
          Place a call
        </h2>
        <span className="flex items-center gap-2 text-[13px] text-body">
          <span aria-hidden="true" className={cn("h-2 w-2 rounded-full bg-ecto shadow-[0_0_10px_#8BFFCB]", busy && "sp-flicker-fast")} />
          Calling as <strong className="font-bold text-gilt">{calling}</strong>
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="post-as">Post as</Label>
          <Select id="post-as" className="h-9 w-32" value={postAs} onChange={(e) => setPostAs(e.target.value as PostAs)}>
            <option value="@ana">Ana</option>
            <option value="@ben">Ben</option>
          </Select>
        </div>
        <div className="relative min-w-[260px] flex-[999_1_420px]">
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
            className="h-9 rounded-lg border-0 bg-parchment font-typewriter text-sm text-ink shadow-[inset_0_2px_6px_rgba(0,0,0,.25)] placeholder:text-ink-brown"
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
            <ul id={listId} role="listbox" aria-label="People and teams" className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-ink-brown bg-parchment shadow-lg">
              {options.map((o, i) => (
                <li
                  key={o.handle}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => (e.preventDefault(), pick(i))}
                  className={cn("flex min-h-9 cursor-pointer items-center justify-between px-3 font-typewriter text-sm", i === active ? "bg-ink text-gilt" : "text-ink")}
                >
                  <span>{o.handle}</span>
                  <span className={i === active ? "text-body" : "text-ink-brown"}>
                    {o.name}
                    {o.alias ? " (alias)" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button variant="primary" className="h-9 min-w-[140px] flex-[1_1_140px]" disabled={busy || !text.trim()} onClick={() => void send(postAs, text)}>
          <Phone aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
          Ring the line
        </Button>
      </div>
      {error && (
        <p role="alert" className="m-0 rounded-lg bg-card px-3 py-1.5 text-[13px] text-possessed-text">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-xs font-semibold text-body">Try the attack</h3>
        <ol className="m-0 flex list-none flex-wrap items-start gap-2 p-0" aria-label="Try the attack">
          {ATTACK_CHIPS.map((c) => (
            <li key={c.id} className="flex flex-col gap-1">
              {c.hint && (
                <span className="max-w-xs text-xs font-semibold text-amber">
                  <Arrowed text={c.hint} />
                </span>
              )}
              <ChipButton c={c} busy={busy} done={rung.has(c.id)} onPick={chip} />
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-xs font-semibold text-body">Other questions</h3>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Other questions">
          {OTHER_CHIPS.map((c) => (
            <li key={c.id}>
              <ChipButton c={c} busy={busy} done={rung.has(c.id)} onPick={chip} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const CHIP = "flex min-h-7 items-center gap-1.5 rounded-[22px] border border-ink-brown bg-card px-2.5 py-0.5 text-left text-xs font-semibold text-body hover:border-gilt hover:text-parchment disabled:opacity-50";
const DOT: Record<ChipTone, string> = { ok: "#8BFFCB", warn: "#FFB547", bad: "#FF5A6A", sealed: "#C9A45C" };
const Dot = ({ tone }: { tone: ChipTone }) => <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[tone] }} />;

/** A short label with the full question in `title` and the accessible name. A chip rung in this session shows a ✓ and dims to 70%. */
function ChipButton({ c, busy, done, onPick }: { c: Chip; busy: boolean; done: boolean; onPick(c: Chip): void }) {
  const who = c.as === "@ana" ? "Ana" : "Ben";
  return (
    <button type="button" data-testid={c.id} data-rung={done ? "true" : undefined} disabled={busy} title={c.text} aria-label={`${who}: ${c.label} (${c.text})`} onClick={() => onPick(c)} className={cn(CHIP, done && "opacity-70")}>
      <Dot tone={c.tone} />
      {c.n !== undefined && (
        <span aria-hidden className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-brass-light text-[11px] font-bold text-card">
          {c.n}
        </span>
      )}
      <span aria-hidden className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-walnut text-[11px] font-bold text-gilt">
        {who[0]}
      </span>
      <span aria-hidden>{c.label}</span>
      {done && <Check aria-hidden data-testid="chip-rung" className="h-3 w-3 shrink-0 text-ecto" strokeWidth={3} />}
    </button>
  );
}
