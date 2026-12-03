// A browser-safe copy of the vault-policy schema in server/vault/policy.ts. That file imports node:fs, so it cannot go
// into a client bundle. lib/policy-schema.test.ts checks that both accept and reject the same documents.
import { z } from "zod";
import { ALLOWED_ANSWER_PATTERN, isValidSecret } from "../core/types";

const answer = z.string().regex(ALLOWED_ANSWER_PATTERN);
/** A plain file name inside the vault folder: no directories, no `..`. */
const fileName = z
  .string()
  .min(1)
  .refine((n) => !n.includes("/") && !n.includes("\\") && n !== "." && n !== "..", "file names only, no paths");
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

const threshold = z.object({ ...base, kind: z.literal("threshold"), secret: z.string().min(1), answers: z.object({ yes: answer, no: answer }) });
const lookup = z.object({ ...base, kind: z.literal("lookup"), file: fileName, keyColumn: z.string().min(1), valueColumn: z.string().min(1), map: z.record(z.string(), answer), notFound: answer });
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

export type PolicyCheck = { ok: true; policy: Policy } | { ok: false; issues: string[] };

/** Validates a parsed vault-policy.json and lists what is wrong in words. */
export function validatePolicy(raw: unknown): PolicyCheck {
  const r = policySchema.safeParse(raw);
  if (r.success) return { ok: true, policy: r.data };
  return { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".") || "policy"}: ${i.message}`) };
}
