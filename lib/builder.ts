// The "Plug in an agent" builder: state in, files out. Nothing here touches the disk or the network.
import { allowedAnswersSchema } from "../core/types";
import finopsPolicy from "../vaults/finops/vault-policy.json";
import secopsPolicy from "../vaults/secops/vault-policy.json";
import devopsPolicy from "../vaults/devops/vault-policy.json";
import people from "../data/people.json";
import { validatePolicy, type Template } from "./policy-schema";

export type Access = "model" | "code" | "never";
export type JackType = "vault" | "familiar";

export interface BuilderFile {
  name: string;
  access: Access;
}
export interface BuilderSecret {
  key: string;
  label: string;
  file: string;
  column: string;
  /** One match column and value, for example category = tools. */
  matchKey: string;
  matchValue: string;
  lo: number;
  hi: number;
  floor: number;
}
export interface BuilderCaller {
  caller: string;
  answers: string;
  bits: number;
  askFirst: boolean;
}
export interface BuilderState {
  type: JackType;
  name: string;
  /** With the @. */
  handle: string;
  tags: string;
  owner: string;
  folder: string;
  files: BuilderFile[];
  secrets: BuilderSecret[];
  questions: Template[];
  sealed: string[];
  callers: BuilderCaller[];
  note: string;
}

export const bare = (handle: string): string => handle.replace(/^@/, "");
export const asHandle = (s: string): string => `@${s.trim().replace(/^@+/, "").replace(/[^A-Za-z0-9_-]/g, "")}`;
export const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export const emptyState = (): BuilderState => ({ type: "vault", name: "", handle: "@", tags: "", owner: "@", folder: "vaults/", files: [], secrets: [], questions: [], sealed: [], callers: [], note: "" });

export const SAMPLE_KEYS = ["finops", "secops", "devops"] as const;
export type SampleKey = (typeof SAMPLE_KEYS)[number];
export const SAMPLE_LABEL: Record<SampleKey, string> = { finops: "FinOps", secops: "SecOps", devops: "DevOps" };

const POLICIES: Record<SampleKey, unknown> = { finops: finopsPolicy, secops: secopsPolicy, devops: devopsPolicy };
/** Files that sit in the sample vault folders but are not listed in their policy: they are never opened. */
const UNLISTED: Record<SampleKey, string[]> = { finops: ["ledger-raw.csv"], secops: ["infrastructure-internal.md"], devops: ["cloud-invoice-2026-11.csv"] };

/** The sample policy as written in vaults/, for tests and for the builder. */
export const samplePolicy = (k: SampleKey): unknown => POLICIES[k];

/** Builder state from a parsed vault-policy.json. Throws a readable error when the policy is not valid. */
export function fromPolicy(raw: unknown, meta: Partial<Pick<BuilderState, "name" | "handle" | "tags" | "folder">> = {}, never: string[] = []): BuilderState {
  const v = validatePolicy(raw);
  if (!v.ok) throw new Error(v.issues.slice(0, 3).join("; "));
  const p = v.policy;
  const handle = meta.handle ?? p.owner;
  const secrets: BuilderSecret[] = p.secrets.map((s) => {
    const [k, val] = Object.entries(s.match)[0] ?? ["", ""];
    return { key: s.key, label: s.label, file: s.file, column: s.column, matchKey: k, matchValue: val, lo: s.lo, hi: s.hi, floor: s.floor };
  });
  const note = typeof (p as Record<string, unknown>)._note === "string" ? ((p as Record<string, unknown>)._note as string) : "";
  return {
    type: "vault",
    name: meta.name ?? bare(p.owner),
    handle,
    tags: meta.tags ?? handle,
    owner: p.owner,
    folder: meta.folder ?? `vaults/${bare(handle)}`,
    files: [...p.modelReads.map((name) => ({ name, access: "model" as const })), ...p.codeOnly.map((name) => ({ name, access: "code" as const })), ...never.map((name) => ({ name, access: "never" as const }))],
    secrets,
    questions: p.questions,
    sealed: [],
    callers: [],
    note,
  };
}

/** A sample: the policy from vaults/, the nameplate from data/people.json, and the sealed subjects of that jack. */
export function fromSample(k: SampleKey, sealedOf: Record<string, string[]> = {}): BuilderState {
  const person = (people as { jack: string; name: string; tags?: string[]; vault?: string }[]).find((x) => x.jack === `@${k}`);
  const s = fromPolicy(POLICIES[k], { name: person?.name ?? SAMPLE_LABEL[k], handle: `@${k}`, tags: (person?.tags ?? [`@${k}`]).join(", "), folder: person?.vault ?? `vaults/${k}` }, UNLISTED[k]);
  return { ...s, sealed: sealedOf[`@${k}`] ?? [] };
}

export const SEALED_SAMPLE: Record<string, string[]> = { "@secops": ["breach", "incident", "intrusion"], "@finops": ["audit finding"] };

/** The vault-policy.json the operator commits. Never-opened files are simply not listed. */
export function buildPolicy(s: BuilderState): Record<string, unknown> {
  return {
    _note: s.note || "Written by the vault owner. Files not listed here are never opened by anyone (deny by default). modelReads: files the document reader may put in a model prompt. codeOnly: files only plain code reads, to compute answers to the questions below; their values never reach a model.",
    owner: s.owner,
    modelReads: s.files.filter((f) => f.access === "model").map((f) => f.name),
    codeOnly: s.files.filter((f) => f.access === "code").map((f) => f.name),
    secrets: s.secrets.map((x) => ({ key: x.key, label: x.label, file: x.file, match: x.matchKey ? { [x.matchKey]: x.matchValue } : {}, column: x.column, lo: x.lo, hi: x.hi, floor: x.floor })),
    questions: s.questions,
  };
}

export function buildPeopleEntry(s: BuilderState): Record<string, unknown> {
  const tags = s.tags.split(/[,\s]+/).filter(Boolean).map(asHandle);
  return s.type === "vault"
    ? { jack: s.handle, name: s.name, kind: "team", answeredBy: "vault", vault: s.folder, tags: tags.length ? tags : [s.handle] }
    : { jack: s.handle, name: s.name, kind: "person", answeredBy: "familiar", slackUserId: "" };
}

/** The sealed.json lines for this jack. Sealed subjects have no field in vault-policy.json. */
export const buildSealedEntry = (s: BuilderState): Record<string, string[]> => (s.sealed.length ? { [s.handle]: s.sealed } : {});

const topicsOf = (s: BuilderState): string[] => [...new Set(s.questions.map((q) => q.topic))];
export const parseAnswers = (text: string): string[] => text.split(/[,\s]+/).map((x) => x.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_")).filter(Boolean);

/** Starting lines, as requests the owner must approve: they land in data/lines.json with status REQUESTED. */
export function buildLines(s: BuilderState): Record<string, unknown>[] {
  return s.callers
    .filter((c) => c.caller.trim())
    .map((c) => ({
      id: `line-${bare(c.caller)}-${bare(s.handle)}`,
      from: asHandle(c.caller),
      to: s.handle,
      topics: topicsOf(s).length ? topicsOf(s) : ["general"],
      allowedAnswers: parseAnswers(c.answers),
      budgetBits: c.bits,
      askFirst: c.askFirst,
      status: "REQUESTED",
      requestedBy: asHandle(c.caller),
      reason: "Starting line from the plug-in builder.",
    }));
}

/** Every answer that can leave this jack: the union of its questions' reply sets. */
export function repliesOf(questions: readonly Template[]): string[] {
  const out = new Set<string>();
  for (const q of questions) {
    if (q.kind === "threshold") {
      out.add(q.answers.yes);
      out.add(q.answers.no);
    } else if (q.kind === "lookup") {
      for (const a of Object.values(q.map)) out.add(a);
      out.add(q.notFound);
    } else {
      for (const g of q.grid) out.add(g.answer);
      out.add(q.above);
    }
  }
  return [...out];
}

export type FieldKey = "handle" | "owner" | "name";
export interface Issues {
  /** Per secret key: what is wrong with its floor. */
  floors: Record<string, string>;
  /** Per field on the nameplate step: what is wrong, in plain words. */
  fields: Partial<Record<FieldKey, string>>;
  /** Each with the step (0-based) it belongs to. */
  general: { text: string; step: number }[];
}

/** Builder steps by index: 0 Type, 1 Nameplate, 2 Files, 3 Floors, 4 Questions, 5 Sealed, 6 Callers. */
export const FIELD_STEP = 1;
export const FLOOR_STEP = 3;
export const CALLER_STEP = 6;

export const FIELD_MESSAGE: Record<FieldKey, string> = {
  handle: "Start with @, then letters, digits, - or _ (like @finops).",
  owner: "Pick an owner like @finops.",
  name: "Give the jack a name.",
};
const HANDLE = /^@[A-Za-z0-9_-]+$/;

/** Plain words for one schema message, by where it points. Raw schema text never reaches the page. */
const plainPolicyIssue = (raw: string): { field?: FieldKey; text?: string; step: number } => {
  const path = raw.split(":")[0] ?? "";
  if (path === "owner") return { field: "owner", step: FIELD_STEP };
  if (path.startsWith("secrets")) return { text: "A secret needs a file, a column, a range and a floor.", step: FLOOR_STEP };
  if (path.startsWith("questions")) return { text: "A question needs its words, a topic and its replies.", step: 4 };
  if (path.startsWith("modelReads") || path.startsWith("codeOnly")) return { text: "Check the file names: plain names only, no folders.", step: 2 };
  return { text: "Something in the vault needs another look.", step: FIELD_STEP };
};

/** Floor rules and the schema, in words. An empty result means the files can be committed. */
export function validateState(s: BuilderState): Issues {
  const issues: Issues = { floors: {}, fields: {}, general: [] };
  if (!HANDLE.test(s.handle)) issues.fields.handle = FIELD_MESSAGE.handle;
  if (!s.name.trim()) issues.fields.name = FIELD_MESSAGE.name;
  if (s.type === "vault" && !HANDLE.test(s.owner)) issues.fields.owner = FIELD_MESSAGE.owner;
  for (const x of s.secrets) {
    const range = x.hi - x.lo + 1;
    if (!Number.isInteger(x.floor) || x.floor <= 0) issues.floors[x.key] = "The floor must be greater than 0.";
    else if (x.floor > range) issues.floors[x.key] = `The floor can't be wider than the range (${range.toLocaleString("en-US")}).`;
  }
  for (const c of s.callers.filter((x) => x.caller.trim())) {
    const r = allowedAnswersSchema.safeParse(parseAnswers(c.answers));
    if (!r.success) issues.general.push({ text: `${c.caller}: replies must be 2 to 16 unique UPPER_SNAKE words.`, step: CALLER_STEP });
    if (!(c.bits > 0)) issues.general.push({ text: `${c.caller}: give the line a budget above 0 bits.`, step: CALLER_STEP });
  }
  if (s.type === "vault") {
    const v = validatePolicy(buildPolicy(s));
    if (!v.ok) {
      for (const raw of v.issues.filter((i) => !/need hi - lo \+ 1 >= floor > 0/.test(i))) {
        const { field, text, step } = plainPolicyIssue(raw);
        if (field) issues.fields[field] ??= FIELD_MESSAGE[field];
        else if (text && !issues.general.some((g) => g.text === text)) issues.general.push({ text, step });
      }
    }
  }
  return issues;
}

/**
 * The issues to show now. A field's issue shows once the field was touched (blur), or once Next or Download was pressed
 * while that field's step was the current one (`submitted` holds those step indexes). Moving to a step marks nothing.
 * A step-wide issue also shows once its step was acted on (`step:<n>` in `touched`, e.g. patching a cord).
 */
export function shownIssues(i: Issues, touched: ReadonlySet<string>, submitted: ReadonlySet<number>): { fields: Issues["fields"]; floors: Issues["floors"]; general: string[] } {
  const fields: Issues["fields"] = {};
  for (const k of Object.keys(i.fields) as FieldKey[]) if (submitted.has(FIELD_STEP) || touched.has(k)) fields[k] = i.fields[k]!;
  const floors: Issues["floors"] = {};
  for (const k of Object.keys(i.floors)) if (submitted.has(FLOOR_STEP) || touched.has(`floor:${k}`)) floors[k] = i.floors[k]!;
  return { fields, floors, general: i.general.filter((g) => submitted.has(g.step) || touched.has(`step:${g.step}`)).map((g) => g.text) };
}

export const isClean = (i: Issues): boolean => i.general.length === 0 && Object.keys(i.floors).length === 0 && Object.keys(i.fields).length === 0;
