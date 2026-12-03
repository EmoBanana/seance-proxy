import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { policySchema as serverSchema } from "../server/vault/policy";
import { policySchema, validatePolicy } from "./policy-schema";

const SAMPLES = ["finops", "secops", "devops"] as const;
const read = (k: string): Record<string, any> => JSON.parse(readFileSync(path.resolve(__dirname, "..", "vaults", k, "vault-policy.json"), "utf8"));
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("client vault-policy schema", () => {
  it.each(SAMPLES)("accepts the %s sample policy", (k) => {
    expect(validatePolicy(read(k))).toMatchObject({ ok: true });
  });

  const bad: [string, (p: any) => void][] = [
    ["a floor of 0", (p) => { p.secrets[0].floor = 0; }],
    ["a floor wider than its range", (p) => { p.secrets[0].floor = 999_999; }],
    ["a secret in a model-read file", (p) => { p.modelReads.push("q4-budget.csv"); p.codeOnly = []; }],
    ["a file both model-read and code-only", (p) => { p.codeOnly.push("approved-vendors.md"); }],
    ["a duplicate secret key", (p) => { p.secrets.push({ ...p.secrets[0] }); }],
    ["a question about an undeclared secret", (p) => { p.questions[0].secret = "nope.{category}"; }],
    ["a path as a file name", (p) => { p.codeOnly.push("../etc/passwd"); }],
    ["an owner without @", (p) => { p.owner = "finops"; }],
    ["a lower-case answer", (p) => { p.questions[0].answers.yes = "yes"; }],
    ["a duplicate question id", (p) => { p.questions.push({ ...p.questions[0] }); }],
    ["identical yes and no", (p) => { p.questions[0].answers.no = p.questions[0].answers.yes; }],
  ];
  it.each(bad)("rejects %s, exactly as the server schema does", (_name, mutate) => {
    const p = clone(read("finops"));
    mutate(p);
    const client = policySchema.safeParse(p);
    const server = serverSchema.safeParse(p);
    expect(client.success).toBe(false);
    expect(server.success).toBe(false);
    expect(validatePolicy(p)).toMatchObject({ ok: false });
  });

  it.each(SAMPLES)("agrees with the server schema on %s, including the issue messages", (k) => {
    const p = clone(read(k));
    p.secrets = p.secrets.map((s: any) => ({ ...s, floor: 0 }));
    const a = policySchema.safeParse(p);
    const b = serverSchema.safeParse(p);
    expect(a.success).toBe(b.success);
    if (!a.success && !b.success) expect(a.error.issues.map((i) => i.message).sort()).toEqual(b.error.issues.map((i) => i.message).sort());
  });

  it("explains what is wrong in words", () => {
    const p = clone(read("finops"));
    p.secrets[0].floor = 0;
    const r = validatePolicy(p);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.join(" ")).toMatch(/floor > 0/);
  });
});
