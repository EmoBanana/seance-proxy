import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SAMPLE_KEYS, SEALED_SAMPLE, buildLines, buildPeopleEntry, buildPolicy, buildSealedEntry, emptyState, fromPolicy, fromSample, isClean, repliesOf, samplePolicy, validateState } from "./builder";
import { validatePolicy } from "./policy-schema";

const root = path.resolve(__dirname, "..");
const readJson = (...p: string[]) => JSON.parse(readFileSync(path.resolve(root, ...p), "utf8"));

describe("the builder's output", () => {
  it.each(SAMPLE_KEYS)("a policy built from the %s sample validates, and is the sample policy", (k) => {
    const state = fromSample(k, SEALED_SAMPLE);
    const policy = buildPolicy(state);
    expect(validatePolicy(policy)).toMatchObject({ ok: true });
    expect(policy).toEqual(readJson("vaults", k, "vault-policy.json"));
    expect(samplePolicy(k)).toEqual(policy);
    expect(isClean(validateState(state))).toBe(true);
  });

  it.each(SAMPLE_KEYS)("the people.json entry for %s is the one in data/people.json", (k) => {
    const entry = readJson("data", "people.json").find((p: { jack: string }) => p.jack === `@${k}`);
    expect(buildPeopleEntry(fromSample(k))).toEqual(entry);
  });

  it("lists the files the model reads, code only and never, and leaves the never files out of the policy", () => {
    const s = fromSample("finops");
    expect(s.files.filter((f) => f.access === "never").map((f) => f.name)).toEqual(["ledger-raw.csv"]);
    const p = buildPolicy(s) as { modelReads: string[]; codeOnly: string[] };
    expect([...p.modelReads, ...p.codeOnly]).not.toContain("ledger-raw.csv");
  });

  it("collects every reply that can leave the jack", () => {
    expect(repliesOf(fromSample("finops").questions).sort()).toEqual(["NEEDS_REVIEW", "NO", "YES"]);
    expect(repliesOf(fromSample("devops").questions)).toEqual(expect.arrayContaining(["QUOTE_RM3K", "CUSTOM_QUOTE"]));
  });

  it("a floor must be greater than 0 and no wider than the range", () => {
    const s = fromSample("finops");
    const key = s.secrets[0]!.key;
    expect(validateState({ ...s, secrets: s.secrets.map((x, i) => (i === 0 ? { ...x, floor: 0 } : x)) }).floors[key]).toMatch(/greater than 0/);
    expect(validateState({ ...s, secrets: s.secrets.map((x, i) => (i === 0 ? { ...x, floor: 120_002 } : x)) }).floors[key]).toMatch(/wider than the range/);
    expect(validateState({ ...s, secrets: s.secrets.map((x, i) => (i === 0 ? { ...x, floor: 120_001 } : x)) }).floors[key]).toBeUndefined();
  });

  it("a secret in a model-read file is caught", () => {
    const s = fromSample("finops");
    const files = s.files.map((f) => (f.name === "q4-budget.csv" ? { ...f, access: "model" as const } : f));
    expect(isClean(validateState({ ...s, files }))).toBe(false);
  });

  it("an empty builder is not ready to commit", () => {
    expect(isClean(validateState(emptyState()))).toBe(false);
  });

  it("a familiar needs only a nameplate: no vault, answered by a familiar", () => {
    const s = { ...emptyState(), type: "familiar" as const, name: "Mira", handle: "@mira" };
    expect(isClean(validateState(s))).toBe(true);
    expect(buildPeopleEntry(s)).toEqual({ jack: "@mira", name: "Mira", kind: "person", answeredBy: "familiar", slackUserId: "" });
  });

  it("starting lines come out as requests the owner must approve", () => {
    const s = { ...fromSample("finops"), callers: [{ caller: "ana", answers: "YES, NO", bits: 4, askFirst: true }] };
    expect(buildLines(s)).toEqual([expect.objectContaining({ id: "line-ana-finops", from: "@ana", to: "@finops", allowedAnswers: ["YES", "NO"], budgetBits: 4, askFirst: true, status: "REQUESTED", requestedBy: "@ana" })]);
    expect(isClean(validateState(s))).toBe(true);
    expect(isClean(validateState({ ...s, callers: [{ caller: "ana", answers: "YES", bits: 4, askFirst: false }] }))).toBe(false);
  });

  it("sealed subjects go to a sealed.json entry for this jack", () => {
    expect(buildSealedEntry({ ...emptyState(), handle: "@finops", sealed: ["audit finding"] })).toEqual({ "@finops": ["audit finding"] });
    expect(buildSealedEntry(emptyState())).toEqual({});
  });

  it("opening a file that is not a valid policy throws a readable error", () => {
    expect(() => fromPolicy({ owner: "x" })).toThrow(/owner/);
  });
});
