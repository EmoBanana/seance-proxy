import { constants } from "node:fs";
import { open, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ALLOWED_ANSWER_PATTERN, isValidSecret } from "../../core/types";
import { sha256 } from "../hash";

const answer = z.string().regex(ALLOWED_ANSWER_PATTERN);
/** A plain file name inside the vault folder: no directories, no `..`. */
const fileName = z
  .string()
  .min(1)
  .refine((n) => n === path.basename(n) && n !== "." && n !== ".." && !n.includes("\\"), "file names only, no paths");
const matchSpec = z.record(z.string(), z.string());
const paramSpec = z.union([z.array(z.string().min(1)).min(1), z.enum(["integer", "money", "text"])]);

const secretDecl = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  file: fileName,
  match: matchSpec,
  column: z.string().min(1),
  lo: z.number().int(),
  hi: z.number().int(),
  floor: z.number().int(),
});

const base = { id: z.string().regex(/^[a-z][a-z0-9_]*$/), topic: z.string().min(1), says: z.string().min(1), params: z.record(z.string(), paramSpec) };

const threshold = z.object({
  ...base,
  kind: z.literal("threshold"),
  secret: z.string().min(1),
  answers: z.object({ yes: answer, no: answer }),
});
const lookup = z.object({
  ...base,
  kind: z.literal("lookup"),
  file: fileName,
  keyColumn: z.string().min(1),
  valueColumn: z.string().min(1),
  map: z.record(z.string(), answer),
  notFound: answer,
});
const quote = z.object({
  ...base,
  kind: z.literal("quote"),
  file: fileName,
  match: matchSpec,
  cost: z.object({ base: z.string().min(1), perUser: z.string().min(1) }),
  margin: z.string().min(1),
  grid: z.array(z.object({ price: z.number().int().positive(), answer })).min(1),
  above: answer,
});

const questionSchema = z.discriminatedUnion("kind", [threshold, lookup, quote]);

export const policySchema = z
  .object({
    owner: z.string().regex(/^@[A-Za-z0-9_-]+$/),
    modelReads: z.array(fileName),
    codeOnly: z.array(fileName),
    secrets: z.array(secretDecl),
    questions: z.array(questionSchema),
  })
  .passthrough()
  .superRefine((p, ctx) => {
    const listed = new Set([...p.modelReads, ...p.codeOnly]);
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (p.modelReads.some((f) => p.codeOnly.includes(f))) issue("a file cannot be both modelReads and codeOnly");
    const keys = new Set<string>();
    for (const s of p.secrets) {
      if (keys.has(s.key)) issue(`duplicate secret ${s.key}`);
      keys.add(s.key);
      if (!isValidSecret({ ...s, owner: p.owner })) issue(`secret ${s.key}: need hi - lo + 1 >= floor > 0`);
      if (!listed.has(s.file)) issue(`secret ${s.key}: file ${s.file} is not listed in modelReads or codeOnly`);
      if (p.modelReads.includes(s.file)) issue(`secret ${s.key}: its file must be codeOnly, never modelReads`);
    }
    const ids = new Set<string>();
    for (const q of p.questions) {
      if (ids.has(q.id)) issue(`duplicate question ${q.id}`);
      ids.add(q.id);
      if (q.kind === "threshold") {
        const cats = q.params.category;
        const choices = Array.isArray(cats) ? cats : [undefined];
        for (const c of choices) {
          const key = c === undefined ? q.secret : q.secret.replaceAll("{category}", c);
          if (!keys.has(key)) issue(`question ${q.id}: secret ${key} is not declared`);
        }
        if (q.answers.yes === q.answers.no) issue(`question ${q.id}: yes and no must differ`);
      } else if (!listed.has(q.file)) {
        issue(`question ${q.id}: file ${q.file} is not listed in modelReads or codeOnly`);
      }
    }
  });

export type Policy = z.infer<typeof policySchema>;
export type Template = Policy["questions"][number];
export type SecretDecl = Policy["secrets"][number];
export type ThresholdTemplate = z.infer<typeof threshold>;
export type LookupTemplate = z.infer<typeof lookup>;
export type QuoteTemplate = z.infer<typeof quote>;

export type PolicyStatus =
  | { state: "ok"; policy: Policy }
  | { state: "none" }
  | { state: "error"; error: string };

export const POLICY_FILE = "vault-policy.json";
const PLAIN_EXTENSIONS = new Set([".md", ".txt", ".csv", ".json"]);
const MAX_BYTES = 1_000_000;

export type FileOp = "read" | "hash" | "list";
export interface FileAccess {
  op: FileOp;
  file: string;
  /** Who asked: plain code, or the document reader (which puts the text in a prompt). */
  as: "code" | "model";
}
export type FileObserver = (access: FileAccess) => void;

export class NotListedError extends Error {
  readonly code = "NOT_LISTED";
  constructor() {
    super("That file is not listed in the vault policy.");
  }
}

/**
 * The only module that opens vault files. Names the policy doesn't list are never opened (deny by default),
 * and a path that resolves outside the vault folder is refused.
 */
export class VaultFiles {
  constructor(
    readonly folder: string,
    private readonly code: ReadonlySet<string>,
    private readonly model: ReadonlySet<string>,
    private readonly observer?: FileObserver,
  ) {}

  /** The files the document reader may read, in listed order. */
  modelFiles(): string[] {
    return [...this.model];
  }

  /** Every file plain code may read (codeOnly and modelReads). */
  codeFiles(): string[] {
    return [...new Set([...this.code, ...this.model])];
  }

  private async open(name: string): Promise<string> {
    const full = path.resolve(this.folder, name);
    const root = await realpath(this.folder);
    const real = await realpath(full);
    if (path.dirname(real) !== root) throw new NotListedError();
    const info = await stat(real);
    if (!info.isFile() || info.size > MAX_BYTES) throw new NotListedError();
    const handle = await open(real, constants.O_RDONLY);
    try {
      return await handle.readFile("utf8");
    } finally {
      await handle.close();
    }
  }

  async readCode(name: string): Promise<string> {
    if (!this.code.has(name) && !this.model.has(name)) throw new NotListedError();
    this.observer?.({ op: "read", file: name, as: "code" });
    return this.open(name);
  }

  async readModel(name: string): Promise<string> {
    if (!this.model.has(name)) throw new NotListedError();
    this.observer?.({ op: "read", file: name, as: "model" });
    return this.open(name);
  }

  /** SHA-256 of the bytes, for data versions and cache keys. The content goes into a digest and nowhere else. */
  async hash(name: string): Promise<string> {
    if (!this.code.has(name) && !this.model.has(name)) throw new NotListedError();
    this.observer?.({ op: "hash", file: name, as: "code" });
    return sha256(await this.open(name));
  }
}

export interface VaultHandle {
  folder: string;
  status: PolicyStatus;
  /** Present when the vault can be read: a valid policy, or no policy file at all. */
  files?: VaultFiles;
}

/** Loads and validates a vault folder. A broken policy disables the vault (no `files`). */
export async function loadVault(folder: string, observer?: FileObserver): Promise<VaultHandle> {
  let names: string[];
  try {
    names = await readdir(folder);
  } catch {
    return { folder, status: { state: "error", error: "Vault folder not found." } };
  }
  if (names.includes(POLICY_FILE)) {
    let raw: unknown;
    try {
      const policyPath = path.join(folder, POLICY_FILE);
      const handle = await open(policyPath, constants.O_RDONLY);
      try {
        raw = JSON.parse(await handle.readFile("utf8"));
      } finally {
        await handle.close();
      }
    } catch {
      return { folder, status: { state: "error", error: `${POLICY_FILE} is not valid JSON.` } };
    }
    const parsed = policySchema.safeParse(raw);
    if (!parsed.success) {
      const error = parsed.error.issues.map((i) => `${i.path.join(".") || "policy"}: ${i.message}`).join("; ");
      return { folder, status: { state: "error", error: error.slice(0, 600) } };
    }
    const p = parsed.data;
    return {
      folder,
      status: { state: "ok", policy: p },
      files: new VaultFiles(folder, new Set(p.codeOnly), new Set(p.modelReads), observer),
    };
  }
  const plain = names.filter((n) => PLAIN_EXTENSIONS.has(path.extname(n).toLowerCase()) && n !== POLICY_FILE).sort();
  observer?.({ op: "list", file: "", as: "code" });
  return { folder, status: { state: "none" }, files: new VaultFiles(folder, new Set(), new Set(plain), observer) };
}
