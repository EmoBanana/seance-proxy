"use client";
import { X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ApiError, type NewLineBody } from "@/lib/api";
import { bare } from "@/lib/format";
import { MAX_BITS, MAX_REASON, MIN_BITS, PRESETS, TOPIC_SUGGESTIONS, bitsHelper, buildBody, modeFor, normaliseAnswer, serverMessage, validateNewLine, type Errors, type FormMode, type NewLineForm as Form } from "@/lib/new-line";
import type { Jack, SealedConfigView } from "@/lib/types";

export interface NewLineFormProps {
  viewer: string | undefined;
  owns: readonly string[];
  jacks: readonly Jack[];
  sealed: SealedConfigView | undefined;
  initialTo?: string;
  /** Lock From and To (the inline form on the patch bay): both selects are left out. */
  fixedFrom?: string;
  fixedTo?: string;
  /** Tighter spacing and no helper line. */
  compact?: boolean;
  /** Button words; the sheet keeps "Open line" and "Request line". */
  labels?: { open: string; request: string };
  onSubmit(mode: FormMode, body: NewLineBody): Promise<void>;
}

const CUSTOM = "custom";

export function NewLineForm({ viewer, owns, jacks, sealed, initialTo, fixedFrom, fixedTo, compact, labels = { open: "Open line", request: "Request line" }, onSubmit }: NewLineFormProps) {
  const isAdmin = viewer === "admin";
  const [f, setF] = useState<Form>({ from: "", to: fixedTo ?? initialTo ?? "", topics: [], answers: ["YES", "NO"], bits: 12, askFirst: false, reason: "" });
  const [preset, setPreset] = useState("yes-no");
  const [customText, setCustomText] = useState("");
  const [topicText, setTopicText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<keyof Errors, boolean>>>({});
  const [serverError, setServerError] = useState<string>();
  const [serverField, setServerField] = useState<keyof Errors>();
  const [busy, setBusy] = useState(false);

  const mode = modeFor(f.to, owns);
  // A requester (not Admin) always asks as themself.
  const lockedFrom = !fixedFrom && !!f.to && mode === "request" && !isAdmin && !!viewer && viewer !== "admin";
  const eff: Form = { ...f, from: fixedFrom ?? (lockedFrom ? (viewer as string) : f.from) };
  const { errors } = useMemo(() => validateNewLine(eff, { owns, sealed }), [eff.from, eff.to, eff.topics, eff.answers, eff.bits, eff.reason, owns, sealed]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = (k: keyof Errors) => (showAll || touched[k] ? errors[k] : undefined) ?? (serverField === k ? serverError : undefined);
  const touch = (k: keyof Errors) => setTouched((t) => ({ ...t, [k]: true }));
  const set = (patch: Partial<Form>) => setF((cur) => ({ ...cur, ...patch }));

  const addTopic = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    touch("topics");
    if (!f.topics.includes(t)) set({ topics: [...f.topics, t] });
    setTopicText("");
  };

  const choosePreset = (id: string) => {
    setPreset(id);
    touch("answers");
    if (id === CUSTOM) set({ answers: parseCustom(customText) });
    else set({ answers: PRESETS.find((p) => p.id === id)?.answers ?? [] });
  };
  const parseCustom = (text: string) => text.split(/[,\n]/).map(normaliseAnswer).filter(Boolean);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setShowAll(true);
    setServerError(undefined);
    setServerField(undefined);
    const v = validateNewLine(eff, { owns, sealed });
    if (!v.valid) return;
    setBusy(true);
    try {
      await onSubmit(v.mode, buildBody(eff, v.mode));
    } catch (err) {
      const m = err instanceof ApiError ? serverMessage(err.code, err.message) : { text: err instanceof Error ? err.message : "Something went wrong." };
      setServerError(m.text);
      setServerField(m.field);
    } finally {
      setBusy(false);
    }
  };

  const helper = bitsHelper(f.bits, f.answers);
  const err = (k: keyof Errors) => show(k);
  const errId = (k: string) => `err-${k}`;

  return (
    <form onSubmit={submit} className={compact ? "space-y-3" : "space-y-4"} aria-label="New line" noValidate>
      {!(fixedFrom && fixedTo) && (
        <>
      <div>
        <Label htmlFor="nl-from">From</Label>
        <Select id="nl-from" value={eff.from} disabled={lockedFrom} onChange={(e) => (set({ from: e.target.value }), touch("from"))} aria-invalid={!!err("from")} aria-describedby={err("from") ? errId("from") : undefined}>
          <option value="">Who is asking?</option>
          {jacks.map((j) => (
            <option key={j.id} value={j.id}>
              {j.name}
            </option>
          ))}
        </Select>
        <Err id={errId("from")} text={err("from")} />
      </div>

      <div>
        <Label htmlFor="nl-to">To</Label>
        <Select id="nl-to" value={f.to} onChange={(e) => (set({ to: e.target.value }), touch("to"))} aria-invalid={!!err("to")} aria-describedby={err("to") ? errId("to") : undefined}>
          <option value="">Who answers?</option>
          {jacks.map((j) => (
            <option key={j.id} value={j.id}>
              {j.name}
            </option>
          ))}
        </Select>
        <Err id={errId("to")} text={err("to")} />
      </div>
        </>
      )}

      <div>
        <Label htmlFor="nl-topic">Topics</Label>
        <div className="mb-2 flex flex-wrap gap-1">
          {f.topics.map((t) => (
            <Badge key={t} tone="slate" className="gap-1">
              {t}
              <button type="button" aria-label={`Remove topic ${t}`} onClick={() => (set({ topics: f.topics.filter((x) => x !== t) }), touch("topics"))}>
                <X aria-hidden className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            id="nl-topic"
            value={topicText}
            placeholder="Type a topic, press Enter"
            onChange={(e) => setTopicText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTopic(topicText);
              }
            }}
            aria-invalid={!!err("topics")}
            aria-describedby={err("topics") ? errId("topics") : undefined}
          />
          <Button type="button" variant="secondary" onClick={() => addTopic(topicText)}>
            Add topic
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1" aria-label="Suggested topics">
          {TOPIC_SUGGESTIONS.filter((s) => !f.topics.includes(s)).map((s) => (
            <button key={s} type="button" onClick={() => addTopic(s)} className="min-h-11 rounded-full border border-line px-3 text-xs text-muted hover:text-parchment" aria-label={`Add suggested topic ${s}`}>
              + {s}
            </button>
          ))}
        </div>
        <Err id={errId("topics")} text={err("topics")} />
      </div>

      <div>
        <Label htmlFor="nl-preset">Allowed answers</Label>
        <Select id="nl-preset" value={preset} onChange={(e) => choosePreset(e.target.value)}>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value={CUSTOM}>Custom</option>
        </Select>
        {preset === CUSTOM && (
          <Input
            aria-label="Custom allowed answers"
            className="mt-2"
            value={customText}
            placeholder="for example GREEN, AMBER, RED"
            onChange={(e) => {
              setCustomText(e.target.value);
              touch("answers");
              set({ answers: parseCustom(e.target.value) });
            }}
            aria-invalid={!!err("answers")}
            aria-describedby={err("answers") ? errId("answers") : undefined}
          />
        )}
        <div className="mt-2 flex flex-wrap gap-1" aria-label="Chosen answers">
          {f.answers.map((a) => (
            <Badge key={a} className="font-mono">
              {a}
            </Badge>
          ))}
        </div>
        <Err id={errId("answers")} text={err("answers")} />
      </div>

      <div>
        <Label htmlFor="nl-bits">Bits per week: {f.bits}</Label>
        <Slider id="nl-bits" aria-label="Bits per week" min={MIN_BITS} max={MAX_BITS} step={1} value={f.bits} onChange={(e) => set({ bits: Number(e.target.value) })} />
        {helper && (
          <p className="mt-1 text-xs text-muted" data-testid="bits-helper">
            {helper}
          </p>
        )}
        <Err id={errId("bits")} text={err("bits")} />
      </div>

      <label className="flex items-center gap-3 text-sm text-parchment">
        <Switch aria-label="Ask before answering" checked={f.askFirst} onCheckedChange={(v) => set({ askFirst: v })} />
        Ask before answering
      </label>

      {mode === "request" && (
        <div>
          <Label htmlFor="nl-reason">Why do you need it?</Label>
          <Textarea id="nl-reason" value={f.reason} onChange={(e) => (set({ reason: e.target.value }), touch("reason"))} aria-invalid={!!err("reason")} aria-describedby={err("reason") ? errId("reason") : "nl-reason-count"} />
          <p id="nl-reason-count" className="mt-1 text-right text-xs text-muted">
            {f.reason.trim().length}/{MAX_REASON}
          </p>
          <Err id={errId("reason")} text={err("reason")} />
        </div>
      )}

      {serverError && !serverField && (
        <p role="alert" className="text-sm text-possessed-text">
          {serverError}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={busy} className="w-full">
        {mode === "open" ? labels.open : labels.request}
      </Button>
      {f.to && !compact && <p className="text-xs text-muted">{mode === "open" ? `You own ${bare(f.to)}, so this opens at once.` : `${bare(f.to)}'s owner will be asked to approve.`}</p>}
    </form>
  );
}

function Err({ id, text }: { id: string; text: string | undefined }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-possessed-text">
      {text}
    </p>
  );
}
