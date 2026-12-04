"use client";
import { Phone } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { ApiError, type Api, type QuestionTemplate } from "@/lib/api";
import { candidates, complete, suggest, tokenAt } from "@/lib/mentions";
import type { CallResult, Jack, LineView } from "@/lib/types";
import { cn } from "@/lib/utils";

export const newSourceRef = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Jacks a text tags, for the candle: matches "@finops" or "@finance" against jacks and tags. */
export function targetsOf(text: string, jacks: readonly Jack[], caller: string): string[] {
  const tags = new Set((text.match(/@[A-Za-z0-9_-]+/g) ?? []).map((t) => t.toLowerCase()));
  return jacks.filter((j) => j.id !== caller && [j.id, ...j.tags].some((t) => tags.has(t.toLowerCase()))).map((j) => j.id);
}

export interface ComposerProps {
  api: Pick<Api, "placeCall" | "questions">;
  jacks: readonly Jack[];
  /** The viewer in effect: the default for "Ask as" when it is a person. */
  viewer?: string | undefined;
  /** The lines on the board: otherwise "Ask as" starts on the first person who has one. */
  lines?: readonly LineView[];
  /** Called with the results the server returned, as soon as it answers. */
  onResults(results: CallResult[]): void;
  /** The targets whose candle should flicker while a question is waiting. */
  onWaiting?(targets: ReadonlySet<string>): void;
}

/** At most three templates are offered under the box. */
export const MAX_TEMPLATES = 3;

/** "Ask as" starts on the viewer when the viewer is a person, else on the first person who has a line, else on the first person. */
export function askAsDefault(people: readonly Jack[], viewer: string | undefined, lines: readonly LineView[] = []): string {
  return people.find((j) => j.id === viewer)?.id ?? people.find((j) => lines.some((l) => l.from === j.id))?.id ?? people[0]?.id ?? "";
}

const NARROW = "(max-width: 479px)";
/** True under 480px wide, kept in step with the window. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(NARROW);
    const read = () => setNarrow(mq.matches);
    read();
    mq.addEventListener?.("change", read);
    return () => mq.removeEventListener?.("change", read);
  }, []);
  return narrow;
}

export function Composer({ api, jacks, viewer, lines, onResults, onWaiting }: ComposerProps) {
  const people = useMemo(() => jacks.filter((j) => j.kind === "person"), [jacks]);
  const [chosen, setChosen] = useState<string>();
  const narrow = useNarrow();
  const fallback = askAsDefault(people, viewer, lines);
  const postAs = people.some((j) => j.id === chosen) ? (chosen as string) : fallback;
  useEffect(() => setChosen(undefined), [viewer]);
  const [templates, setTemplates] = useState<{ jack: string; questions: QuestionTemplate[] }>();
  const cache = useRef(new Map<string, QuestionTemplate[]>());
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

  // The agent the text tags (a team answered by a vault): its question templates are offered under the box.
  const tagged = useMemo(() => {
    const id = targetsOf(text, jacks, postAs).find((t) => jacks.find((j) => j.id === t)?.answeredBy === "vault");
    return id ? jacks.find((j) => j.id === id) : undefined;
  }, [text, jacks, postAs]);
  const taggedId = tagged?.id;
  useEffect(() => {
    if (!taggedId) return;
    const hit = cache.current.get(taggedId);
    if (hit) return setTemplates({ jack: taggedId, questions: hit });
    let gone = false;
    api
      .questions(taggedId)
      .then((r) => {
        cache.current.set(taggedId, r.questions);
        if (!gone) setTemplates({ jack: taggedId, questions: r.questions });
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [api, taggedId]);
  const offered = tagged && templates?.jack === tagged.id ? templates.questions.slice(0, MAX_TEMPLATES) : [];

  const send = async (as: string, body: string) => {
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

  return (
    <section aria-label="Place a call" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="ask-as">Ask as</Label>
          <Select id="ask-as" wrapClassName="w-32" value={postAs} onChange={(e) => setChosen(e.target.value)}>
            {people.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="relative min-w-[260px] flex-[999_1_420px]">
          <Label htmlFor="question">Question</Label>
          <Input
            id="question"
            ref={inputRef}
            value={text}
            placeholder={narrow ? "Tag someone with @…" : "Tag someone with @, for example @finops is it approved?"}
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

      {tagged && offered.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{tagged.name} can answer:</span>
          {offered.map((q) => (
            <button
              key={q.id}
              type="button"
              title={q.says}
              data-testid="template-chip"
              onClick={() => {
                const next = `${tagged.id} ${q.says}`;
                setText(next);
                setCursor(next.length);
                inputRef.current?.focus();
              }}
              className="min-h-6 rounded-[22px] border border-ink-brown bg-card px-2.5 py-0.5 text-left text-xs font-semibold text-body hover:border-gilt hover:text-parchment"
            >
              {q.says}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
