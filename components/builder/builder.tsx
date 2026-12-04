"use client";
import { Check, ChevronLeft, ChevronRight, Copy, Download, FolderOpen, Plus, X } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { SAMPLE_KEYS, SAMPLE_LABEL, SEALED_SAMPLE, asHandle, bare, buildLines, buildPeopleEntry, buildPolicy, buildSealedEntry, CALLER_STEP, emptyState, fromPolicy, fromSample, isClean, repliesOf, shownIssues, slug, validateState, type Access, type BuilderState, type SampleKey } from "@/lib/builder";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";
import { cn } from "@/lib/utils";
import { Field, FIELD, Note, P, Step, TYPED } from "./parts";

const STEPS = ["Type", "Nameplate", "Files", "Floors", "Questions", "Sealed", "Callers"];
const ACCESS: { key: Access; label: string; on: string }[] = [
  { key: "model", label: "Model reads", on: "bg-ecto" },
  { key: "code", label: "Code only", on: "bg-brass-light" },
  { key: "never", label: "Never", on: "bg-possessed-text" },
];
const ACCESS_COLOR: Record<Access, string> = { model: "#8BFFCB", code: "#D9B26A", never: "#FF8A95" };
const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`;
const FILE_NAME = /^[^/\\]+$/;

export function Builder() {
  const seance = useSeance();
  const [s, setS] = useState<BuilderState>(emptyState());
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [submitted, setSubmitted] = useState<ReadonlySet<number>>(new Set());
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string }>();
  const [fileName, setFileName] = useState("");
  const [sealText, setSealText] = useState("");
  const [copied, setCopied] = useState<string>();
  const [draft, setDraft] = useState({ caller: "", answers: "YES, NO", bits: 8, askFirst: false });
  const open = useRef<HTMLInputElement>(null);
  const settings = usePoll((sig) => seance.api.settings(sig), { key: `builder-settings:${seance.viewer ?? ""}`, everyMs: 30_000, enabled: !!seance.state });
  const set = (patch: Partial<BuilderState>) => setS((cur) => ({ ...cur, ...patch }));
  const vault = s.type === "vault";
  const issues = validateState(s);
  const clean = isClean(issues);
  const shown = shownIssues(issues, touched, submitted);
  const touch = (k: string) => setTouched((t) => (t.has(k) ? t : new Set(t).add(k)));
  /** Next and Download mark only the step on screen; the step Next moves to starts calm. */
  const submit = () => setSubmitted((cur) => (cur.has(step) ? cur : new Set(cur).add(step)));
  const next = () => (submit(), setStep(step + 1));
  const houseCount = settings.data?.sealed.everyone.length;

  const setHandle = (raw: string) =>
    setS((cur) => {
      const handle = raw.trim();
      return { ...cur, handle, owner: cur.owner === cur.handle || cur.owner === "@" || cur.owner === "" ? handle : cur.owner, folder: cur.folder === `vaults/${bare(cur.handle)}` || cur.folder === "vaults/" ? `vaults/${bare(handle)}` : cur.folder };
    });
  const sample = (k: SampleKey) => {
    setS(fromSample(k, SEALED_SAMPLE));
    setMsg({ tone: "ok", text: `Filled in with the ${SAMPLE_LABEL[k]} sample vault.` });
  };
  const openFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const next = fromPolicy(JSON.parse(await f.text()));
      setS((cur) => ({ ...next, name: cur.name || next.name, sealed: cur.sealed, callers: cur.callers }));
      setMsg({ tone: "ok", text: `Opened ${f.name}.` });
    } catch (err) {
      setMsg({ tone: "bad", text: `That file is not a valid vault-policy.json: ${err instanceof Error ? err.message : "it could not be read."}` });
    }
  };
  const download = () => {
    submit();
    if (!clean) return;
    const url = URL.createObjectURL(new Blob([json(buildPolicy(s))], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "vault-policy.json";
    a.click();
    URL.revokeObjectURL(url);
  };
  const copy = async (what: string, value: unknown) => {
    try {
      await navigator.clipboard.writeText(json(value));
      setCopied(what);
    } catch {
      setMsg({ tone: "bad", text: "Your browser would not copy. Select the text and copy it by hand." });
    }
  };

  const setFile = (i: number, patch: Partial<BuilderState["files"][number]>) => set({ files: s.files.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const setSecret = (i: number, patch: Partial<BuilderState["secrets"][number]>) => set({ secrets: s.secrets.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const codeFiles = s.files.filter((f) => f.access === "code");
  const replies = repliesOf(s.questions);
  const count = (a: Access) => s.files.filter((f) => f.access === a).length;
  const lines = buildLines(s);
  const preview = [...Object.values(shown.fields), ...Object.values(shown.floors), ...shown.general];

  return (
    <>
      <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Start">
        <span className="text-[13px] font-semibold text-body">Start from a sample</span>
        {SAMPLE_KEYS.map((k) => (
          <Button key={k} variant="secondary" size="sm" onClick={() => sample(k)}>
            {SAMPLE_LABEL[k]}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => open.current?.click()}>
          <FolderOpen aria-hidden className="h-3.5 w-3.5" />
          Open a vault-policy.json
        </Button>
        <input ref={open} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Choose a vault-policy.json" onChange={openFile} />
      </div>
      {msg && (
        <p role={msg.tone === "bad" ? "alert" : "status"} className={cn("m-0 text-sm", msg.tone === "bad" ? "text-possessed-text" : "text-ecto")}>
          {msg.text}
        </p>
      )}

      <nav aria-label="Steps">
        <ol aria-label={`Step ${step + 1} of ${STEPS.length}`} className="m-0 flex list-none flex-wrap gap-1.5 rounded-[14px] border border-line bg-nav p-1.5">
          {STEPS.map((t, i) => (
            <li key={t}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                onClick={() => setStep(i)}
                className={cn("inline-flex min-h-8 items-center gap-2 rounded-full pl-1 pr-3 text-[13px] font-semibold", i === step ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B]" : "text-body hover:bg-walnut hover:text-parchment")}
              >
                <span aria-hidden="true" className={cn("grid h-6 w-6 place-items-center rounded-full font-display text-xs shadow-[0_0_0_2px_#8A6A35]", i < step ? "bg-ecto text-soot" : "bg-[#050302] text-gilt")}>
                  {i < step ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
                {t}
                {i < step && <span className="sr-only"> (done)</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex flex-wrap items-start gap-3.5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
          {step === 0 && (
          <Step n={1} title="What answers this jack?">
            <div role="radiogroup" aria-labelledby="s1" className="flex flex-wrap gap-3">
              {([["vault", "A team vault", "A folder the team owns. Plain code and the spirit model answer from the files you allow, nothing else."], ["familiar", "A personal familiar", "Séance Familiar answers for one person, and that person approves each reply before it goes out."]] as const).map(([k, t, c]) => {
                const on = s.type === k;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} onClick={() => set({ type: k })} className={cn("flex min-w-[240px] flex-[1_1_240px] cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3.5 text-left text-parchment", on ? "border-ecto bg-[#1E2A22] shadow-[0_0_22px_rgba(139,255,203,.18)]" : "border-line-strong bg-walnut")}>
                    <span aria-hidden="true" className={cn("mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 shadow-[inset_0_0_0_4px_#1B110B]", on ? "border-ecto bg-ecto" : "border-faint")} />
                    <span className="flex flex-col gap-1.5">
                      <span className="text-[15px] font-bold">{t}</span>
                      <span className="text-[13px] leading-normal text-body">{c}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Step>
          )}

          {step === 1 && (
          <Step n={2} title="Engrave the nameplate">
            <div className="flex flex-wrap gap-3">
              <Field label="Name on the board" error={shown.fields.name}>
                <input className={cn(FIELD, shown.fields.name && "border-possessed")} value={s.name} aria-invalid={shown.fields.name ? true : undefined} onChange={(e) => set({ name: e.target.value })} onBlur={() => touch("name")} placeholder="FinOps" />
              </Field>
              <Field label="Jack handle" error={shown.fields.handle}>
                <input className={cn(TYPED, shown.fields.handle && "border-possessed")} value={s.handle} aria-invalid={shown.fields.handle ? true : undefined} onChange={(e) => setHandle(e.target.value)} onBlur={() => touch("handle")} placeholder="@finops" />
              </Field>
              <Field label="Also rings for (Slack tags)">
                <input className={TYPED} value={s.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="@finance" />
              </Field>
              <Field label="Owner who approves lines" error={shown.fields.owner}>
                <input className={cn(TYPED, shown.fields.owner && "border-possessed")} value={s.owner} aria-invalid={shown.fields.owner ? true : undefined} onChange={(e) => set({ owner: e.target.value.trim() })} onBlur={() => touch("owner")} placeholder="@finops" />
              </Field>
              {vault && (
                <Field label="Vault folder" className="flex-[2_1_300px]">
                  <input className={TYPED} value={s.folder} onChange={(e) => set({ folder: e.target.value })} placeholder="vaults/finops" />
                </Field>
              )}
            </div>
          </Step>
          )}

          {step === 2 && (
          <Step n={3} title="What may it open?">
            {!vault ? (
              <P>A familiar reads no vault. Séance Familiar drafts the reply and its owner approves it, so there are no files to list.</P>
            ) : (
              <>
                <P>
                  <strong className="font-semibold text-ecto">Model reads</strong>: the spirit model may quote it into a prompt. <strong className="font-semibold text-gilt">Code only</strong>: plain code computes answers from it, and its values never reach a model. <strong className="font-semibold text-possessed-text">Never</strong>: nobody opens it. Files you don't list are never opened.
                </P>
                {s.files.length === 0 && <Note>No files yet. Add the names of the files in the vault folder.</Note>}
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {s.files.map((f, i) => (
                    <li key={f.name} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 rounded-xl border border-line bg-row py-2 pl-3.5 pr-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ACCESS_COLOR[f.access]} strokeWidth="1.8" strokeLinejoin="round" className="shrink-0"><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></svg>
                        <span className="break-all font-typewriter text-sm text-parchment">{f.name}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span role="group" aria-label={`Who may open ${f.name}`} className="inline-flex rounded-full border border-line-strong bg-soot p-[3px]">
                          {ACCESS.map((o) => (
                            <button key={o.key} type="button" aria-pressed={f.access === o.key} onClick={() => setFile(i, { access: o.key })} className={cn("min-h-8 min-w-8 whitespace-nowrap rounded-full px-3 text-xs font-semibold", f.access === o.key ? `${o.on} text-soot` : "text-body hover:text-parchment")}>
                              {o.label}
                            </button>
                          ))}
                        </span>
                        <button type="button" aria-label={`Remove ${f.name}`} onClick={() => set({ files: s.files.filter((_, j) => j !== i) })} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:text-parchment">
                          <X aria-hidden className="h-4 w-4" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-end gap-2.5">
                  <Field label="Add a file by name" className="flex-[1_1_260px]">
                    <input className={TYPED} value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="q4-budget.csv" />
                  </Field>
                  <Button variant="secondary" disabled={!FILE_NAME.test(fileName.trim()) || s.files.some((f) => f.name === fileName.trim())} onClick={() => (set({ files: [...s.files, { name: fileName.trim(), access: "model" }] }), setFileName(""))}>
                    <Plus aria-hidden className="h-3.5 w-3.5" />
                    Add the file
                  </Button>
                </div>
              </>
            )}
          </Step>
          )}

          {step === 3 && (
          <Step n={4} title="Secrets and their floors">
            {!vault ? (
              <P>A familiar guards no figures, so there are no floors to set.</P>
            ) : (
              <>
                <P>A floor is the narrowest window anyone may ever learn. The auditor checks every possible reply against it before code looks at the real value, so even a run of clever questions can't pin a secret down.</P>
                {s.secrets.length === 0 && <Note>No secrets yet. Add one when a code-only file holds a figure worth guarding.</Note>}
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {s.secrets.map((x, i) => {
                    const range = Math.max(1, x.hi - x.lo + 1);
                    const share = Math.max(0, Math.min(100, (x.floor / range) * 100));
                    const err = shown.floors[x.key];
                    return (
                      <li key={x.key} className="flex flex-col gap-2.5 rounded-xl border border-line bg-row px-3.5 py-3">
                        <div className="flex flex-wrap gap-3">
                          <Field label="Label">
                            <input className={FIELD} value={x.label} onChange={(e) => setSecret(i, { label: e.target.value })} />
                          </Field>
                          <Field label="File (code only)">
                            <Select value={x.file} onChange={(e) => setSecret(i, { file: e.target.value })}>
                              {!codeFiles.some((f) => f.name === x.file) && <option value={x.file}>{x.file}</option>}
                              {codeFiles.map((f) => (
                                <option key={f.name}>{f.name}</option>
                              ))}
                            </Select>
                          </Field>
                          <Field label="Column">
                            <input className={TYPED} value={x.column} onChange={(e) => setSecret(i, { column: e.target.value })} />
                          </Field>
                          <Field label="Match column">
                            <input className={TYPED} value={x.matchKey} onChange={(e) => setSecret(i, { matchKey: e.target.value })} />
                          </Field>
                          <Field label="Match value">
                            <input className={TYPED} value={x.matchValue} onChange={(e) => setSecret(i, { matchValue: e.target.value })} />
                          </Field>
                        </div>
                        <div className="flex flex-wrap items-end gap-3">
                          <Field label="Range from" className="min-w-[120px] flex-[1_1_120px]">
                            <input className={TYPED} inputMode="numeric" value={x.lo} onChange={(e) => setSecret(i, { lo: Number.parseInt(e.target.value, 10) || 0 })} />
                          </Field>
                          <Field label="Range to" className="min-w-[120px] flex-[1_1_120px]">
                            <input className={TYPED} inputMode="numeric" value={x.hi} onChange={(e) => setSecret(i, { hi: Number.parseInt(e.target.value, 10) || 0 })} />
                          </Field>
                          <Field label={`Floor for ${x.label}`} className="min-w-[140px] flex-[1_1_140px]">
                            <input className={cn(TYPED, "text-gilt", err && "border-possessed")} inputMode="numeric" aria-invalid={err ? true : undefined} aria-describedby={err ? `floor-err-${i}` : undefined} value={x.floor} onChange={(e) => setSecret(i, { floor: Number.parseInt(e.target.value, 10) || 0 })} onBlur={() => touch(`floor:${x.key}`)} />
                          </Field>
                          <Button variant="ghost" size="sm" aria-label={`Remove ${x.label}`} onClick={() => set({ secrets: s.secrets.filter((_, j) => j !== i) })}>
                            Remove
                          </Button>
                        </div>
                        <div aria-hidden="true" className="flex flex-col gap-1.5">
                          <span className="relative block h-[18px] rounded bg-soot ring-1 ring-line-strong">
                            <span className="absolute -inset-y-1 box-border border-x-2 border-brass-light bg-brass-light/20" style={{ left: `${(100 - share) / 2}%`, width: `${share}%` }} />
                          </span>
                          <span className="flex justify-between text-xs text-muted">
                            <span>{x.lo.toLocaleString("en-US")}</span>
                            <span>never narrower than {x.floor.toLocaleString("en-US")}</span>
                            <span>{x.hi.toLocaleString("en-US")}</span>
                          </span>
                        </div>
                        {err && (
                          <p id={`floor-err-${i}`} role="alert" className="m-0 text-sm text-possessed-text">
                            {err}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <Button
                  variant="secondary"
                  className="self-start"
                  disabled={codeFiles.length === 0}
                  onClick={() => set({ secrets: [...s.secrets, { key: `${bare(s.handle)}.${slug(`secret ${s.secrets.length + 1}`)}`, label: `Secret ${s.secrets.length + 1}`, file: codeFiles[0]!.name, column: "value", matchKey: "", matchValue: "", lo: 0, hi: 100000, floor: 10000 }] })}
                >
                  <Plus aria-hidden className="h-3.5 w-3.5" />
                  Add a secret
                </Button>
                {codeFiles.length === 0 && <Note>Mark a file Code only first: secrets live in code-only files.</Note>}
              </>
            )}
          </Step>
          )}

          {step === 4 && (
          <Step n={5} title="Questions it can answer">
            {!vault ? (
              <P>A familiar answers in the owner's own words, so it has no question templates.</P>
            ) : (
              <>
                <P>The spirit model only fills in the blanks of a question. Code does the answering, so the model never sees a figure.</P>
                {s.questions.length === 0 && <Note>No questions yet. A vault with no questions answers nothing.</Note>}
                <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                  {s.questions.map((q, i) => (
                    <li key={q.id} className="slip flex flex-col gap-2 rounded-[10px] px-4 py-3 shadow-[0_8px_18px_rgba(0,0,0,.4)]">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-engraved text-[13px] font-bold tracking-[0.16em] text-ink-brown">
                          {q.kind === "threshold" ? "Threshold · code compares, auditor checks the floor first" : q.kind === "lookup" ? `Lookup · code reads ${q.file}` : `Quote · code prices from ${q.file}`}
                        </span>
                        <Button variant="paper" size="sm" aria-label={`Remove question ${q.id}`} onClick={() => set({ questions: s.questions.filter((_, j) => j !== i) })}>
                          Remove
                        </Button>
                      </span>
                      <label className="flex flex-col gap-1 font-engraved text-[13px] font-bold tracking-[0.1em] text-ink-brown">
                        The question
                        <textarea rows={2} className="min-h-9 resize-none [field-sizing:content] rounded-md border border-ink-brown bg-parchment px-3 py-1.5 font-typewriter text-[15px] normal-case tracking-normal text-ink" value={q.says} onChange={(e) => set({ questions: s.questions.map((x, j) => (j === i ? ({ ...x, says: e.target.value } as typeof x) : x)) })} />
                      </label>
                      <label className="flex flex-col gap-1 font-engraved text-[13px] font-bold tracking-[0.1em] text-ink-brown">
                        Topic
                        <input className="h-9 rounded-md border border-ink-brown bg-parchment px-3 font-typewriter text-sm normal-case tracking-normal text-ink" value={q.topic} onChange={(e) => set({ questions: s.questions.map((x, j) => (j === i ? { ...x, topic: e.target.value } : x)) })} />
                      </label>
                      <span className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink-brown">
                        Replies
                        {repliesOf([q]).map((r) => (
                          <span key={r} className="rounded border border-ink-brown px-2.5 py-1 font-typewriter font-normal text-ink">
                            {r}
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
                <Button
                  variant="secondary"
                  className="self-start"
                  disabled={s.secrets.length === 0}
                  onClick={() => {
                    const sec = s.secrets[0]!;
                    set({ questions: [...s.questions, { id: `${slug(sec.label)}_at_least_${s.questions.length + 1}`.replace(/^[^a-z]+/, "q_"), kind: "threshold", topic: "budget", says: `Is the ${sec.label} at least {amount}?`, params: { amount: "money" }, secret: sec.key, answers: { yes: "YES", no: "NO" } }] });
                  }}
                >
                  <Plus aria-hidden className="h-3.5 w-3.5" />
                  Add a threshold question
                </Button>
              </>
            )}
          </Step>
          )}

          {step === 5 && (
          <Step n={6} title="Seal the subjects it never discusses">
            <P>
              Any question that touches a sealed subject gets the same reply, whether or not anything exists: <span className="font-typewriter text-parchment">“Can neither confirm nor deny.”</span>
            </P>
            <ul aria-label="Sealed subjects" className="m-0 flex list-none flex-wrap gap-2 p-0">
              {s.sealed.map((t) => (
                <li key={t} className="inline-flex items-center gap-1 rounded-full border border-possessed bg-red-soft pl-3.5 font-typewriter text-sm text-[#FFD9DD]">
                  {t}
                  <button type="button" aria-label={`Unseal ${t}`} onClick={() => set({ sealed: s.sealed.filter((x) => x !== t) })} className="grid h-8 w-8 place-items-center rounded-full">
                    <X aria-hidden className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
              <li className="inline-flex min-h-8 items-center gap-2 rounded-full border border-brass-edge px-3 text-xs text-body">
                House list · {houseCount !== undefined ? `${houseCount} subjects` : "sealed"}, on every jack
              </li>
            </ul>
            <form
              className="flex flex-wrap items-end gap-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                const t = sealText.trim().toLowerCase();
                if (t && !s.sealed.includes(t)) set({ sealed: [...s.sealed, t] });
                setSealText("");
              }}
            >
              <Field label="Seal another subject" className="flex-[1_1_260px]">
                <input className={TYPED} value={sealText} onChange={(e) => setSealText(e.target.value)} placeholder="e.g. write-off" />
              </Field>
              <Button type="submit" variant="danger">
                Seal it
              </Button>
            </form>
          </Step>
          )}

          {step === 6 && (
          <Step n={7} title="Whitelist the callers">
            <P>Each caller gets a cord with its own tag: which replies may travel, how many bits it can spend before it hangs up, and whether you see each reply first. They are written as requests the owner must approve.</P>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {s.callers.map((c, i) => (
                <li key={`${c.caller}-${i}`} className="flex flex-wrap items-center gap-x-6 gap-y-2.5 rounded-xl border border-line bg-row px-3.5 py-2">
                  <span className="flex min-w-[120px] flex-[1_1_120px] items-center gap-2.5">
                    <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-amber shadow-[0_0_10px_#FFB547]" />
                    <span className="font-engraved text-base font-bold text-gilt">{c.caller}</span>
                  </span>
                  <span className="min-w-[200px] flex-[2_1_220px] font-typewriter text-sm text-parchment">{c.answers}</span>
                  <span className="min-w-[120px] flex-[1_1_120px] text-sm text-body">
                    {c.bits} bits · ask first {c.askFirst ? "on" : "off"}
                  </span>
                  <Button variant="ghost" size="sm" aria-label={`Remove ${c.caller}`} onClick={() => set({ callers: s.callers.filter((_, j) => j !== i) })}>
                    Remove
                  </Button>
                </li>
              ))}
              <li className="flex flex-wrap items-end gap-x-3 gap-y-2 rounded-xl border border-dashed border-brass-edge px-3.5 py-2">
                <Field label="Caller" className="min-w-[150px] flex-[1_1_150px]">
                  <input className={TYPED} list="builder-callers" value={draft.caller} onChange={(e) => setDraft({ ...draft, caller: e.target.value })} placeholder="@ana" />
                  <datalist id="builder-callers">
                    {(seance.state?.jacks ?? []).filter((j) => j.id !== s.handle).map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.name}
                      </option>
                    ))}
                  </datalist>
                </Field>
                <Field label="Replies on the tag" className="min-w-[200px] flex-[2_1_200px]">
                  <input className={TYPED} value={draft.answers} onChange={(e) => setDraft({ ...draft, answers: e.target.value })} />
                </Field>
                <Field label="Bit budget" className="min-w-[110px] flex-[1_1_110px]">
                  <input className={TYPED} inputMode="numeric" value={draft.bits} onChange={(e) => setDraft({ ...draft, bits: Number.parseInt(e.target.value, 10) || 0 })} />
                </Field>
                <label className="flex min-h-8 items-center gap-2 text-[13px] text-body">
                  <input type="checkbox" className="h-5 w-5 accent-ecto" checked={draft.askFirst} onChange={(e) => setDraft({ ...draft, askFirst: e.target.checked })} />
                  Ask me first
                </label>
                <Button
                  variant="secondary"
                  disabled={!draft.caller.trim()}
                  onClick={() => {
                    set({ callers: [...s.callers, { caller: asHandle(draft.caller), answers: draft.answers, bits: draft.bits, askFirst: draft.askFirst }] });
                    touch(`step:${CALLER_STEP}`);
                    setDraft({ caller: "", answers: draft.answers, bits: draft.bits, askFirst: false });
                  }}
                >
                  Patch the cord
                </Button>
              </li>
            </ul>
          </Step>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
              <ChevronLeft aria-hidden className="h-3.5 w-3.5" />
              Back
            </Button>
            {step < STEPS.length - 1 && (
              <Button variant="primary" onClick={next}>
                Next
                <ChevronRight aria-hidden className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        <aside aria-label="Preview" className="walnut sticky top-4 flex w-[300px] min-w-0 max-w-full flex-[0_1_300px] flex-col gap-3 rounded-[14px] px-4 py-3.5 shadow-[0_30px_60px_rgba(0,0,0,.5)]">
          <span className="eyebrow">How it will sit on the board</span>
          <div className="flex flex-col items-center gap-3 rounded-xl bg-board px-4 py-4 shadow-[inset_0_0_0_1px_#4A3121,inset_0_12px_30px_rgba(0,0,0,.6)]">
            <span className="flex items-center gap-[9px] rounded-md border border-brass-edge bg-card px-3 py-1.5 shadow-[inset_0_1px_0_rgba(244,213,141,.16)]">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: clean ? "#8BFFCB" : "#FFB547", boxShadow: `0 0 12px ${clean ? "#8BFFCB" : "#FFB547"}` }} />
              <span className="flex flex-col gap-px">
                <span data-testid="preview-name" className="font-engraved text-[15px] font-bold leading-[1.1] tracking-[0.06em] text-gilt">
                  {s.name.trim() || "New jack"}
                </span>
                <span className="text-[11px] text-muted">{vault ? "Vault" : "Familiar · asks first"}</span>
              </span>
            </span>
            <span aria-hidden="true" className="socket h-9 w-9" />
          </div>
          <dl className="m-0 flex flex-col gap-2">
            {(
              [
                ["Replies that can leave", vault ? (replies.length ? replies.join(", ") : "None yet") : "Whatever the owner approves"],
                ["Files", vault ? `${count("model")} the model reads · ${count("code")} code only · ${count("never")} never opened` : "None"],
                ["Secrets", vault ? (s.secrets.length ? `${s.secrets.length}, each with a floor` : "None") : "None"],
                ["Sealed", s.sealed.length ? `${s.sealed.join(", ")}, plus the house list` : "The house list"],
                ["Cords", lines.length ? `${lines.map((l) => String(l.from)).join(", ")} (requested)` : "None yet"],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5">
                <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{k}</dt>
                <dd className="m-0 text-[13px] leading-snug text-parchment">{v}</dd>
              </div>
            ))}
          </dl>
          {preview.length > 0 && (
            <ul role="alert" aria-label="Things to fix" className="m-0 flex list-none flex-col gap-1.5 rounded-[10px] border border-possessed bg-red-soft p-3 text-[13px] leading-snug text-[#FFD9DD]">
              {preview.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2">
            {!clean && <p className="m-0 text-xs text-muted">{preview.length > 0 ? "Fix the marked fields to download." : "Finish each step to download."}</p>}
            <Button variant="primary" className="min-h-9" disabled={!vault || !clean} onClick={download}>
              <Download aria-hidden className="h-3.5 w-3.5" />
              Download vault-policy.json
            </Button>
            <Button variant="secondary" disabled={!clean} onClick={() => copy("people", buildPeopleEntry(s))}>
              {copied === "people" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
              Copy the people.json entry
            </Button>
            <details className="rounded-[10px] border border-line bg-card px-3.5 py-2.5 text-[13px] text-body">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-gilt">Also needed for sealed subjects and starting lines</summary>
              <div className="flex flex-col gap-2 pb-2">
                <Button variant="ghost" size="sm" disabled={s.sealed.length === 0} onClick={() => copy("sealed", buildSealedEntry(s))}>
                  Copy the sealed.json entry
                </Button>
                <Button variant="ghost" size="sm" disabled={lines.length === 0} onClick={() => copy("lines", lines)}>
                  Copy the lines.json entries
                </Button>
              </div>
            </details>
            <p role="status" className="m-0 min-h-5 text-[13px] text-ecto">
              {copied ? `Copied the ${copied === "people" ? "people.json entry" : copied === "sealed" ? "sealed.json entry" : "lines.json entries"}.` : ""}
            </p>
          </div>
          <p className="m-0 text-[13px] leading-relaxed text-body" data-testid="save-hint">
            {vault ? `Save it as vaults/${bare(s.handle) || "<handle>"}/vault-policy.json, ` : "Familiars have no vault. "}add the jack to data/people.json, and restart the exchange.
          </p>
          <Note>Nothing here is saved to disk or sent anywhere. Plugging in patches no cords: every line still needs its owner's approval.</Note>
        </aside>
      </div>
    </>
  );
}
