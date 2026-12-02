import { describe, expect, it } from "vitest";
import { readDocuments } from "../agents/documents";
import { parseQuestion } from "../agents/parse";
import { loadConfig } from "../env";
import { createGeminiBackend } from "../llm/gemini";
import { createLlm, withFallback } from "../llm/provider";
import { fakeClock, REPO_ROOT, sampleVault, seededState } from "./helpers";

/**
 * Optional: runs against the real Gemini API and skips when GEMINI_API_KEY is not set.
 * Only the repo's sample files are sent, and the key is never printed. CI has no key, so this file skips there.
 */
const key = process.env.GEMINI_API_KEY?.trim();
const config = loadConfig({ ...process.env, MODE: "sandbox", LLM_PROVIDER: "gemini", ...(key ? { GEMINI_API_KEY: key } : {}) }, REPO_ROOT);

describe.skipIf(!key)("real Gemini API (optional)", () => {
  const llm = () => createLlm({ config, provider: withFallback(createGeminiBackend(config)), clock: fakeClock() });

  it("parses a table question into a template without seeing the data", async () => {
    const vault = await sampleVault("finops");
    const state = await seededState();
    const out = await parseQuestion({
      text: "is the tools budget above RM50k?",
      line: state.lines["line-ben-finops"]!,
      policy: vault.status.state === "ok" ? vault.status.policy : undefined,
      files: vault.files,
      sealedSubjects: ["layoff", "salary"],
      llm: llm(),
    });
    expect(["rules", config.geminiModel, config.geminiFallbackModel]).toContain(out.agent);
    if (out.agent !== "rules") expect(out.parsed).toMatchObject({ kind: "threshold", questionId: "budget_left_at_least", x: 50001 });
  }, 60_000);

  it("answers the document question with one allowed answer", async () => {
    const vault = await sampleVault("secops");
    const allowed = ["COMPLIANT", "NOT_COMPLIANT", "NEEDS_REVIEW"];
    const r = await readDocuments({ text: "is our EU environment compliant?", topic: "compliance", allowedAnswers: allowed, files: vault.files!, llm: llm(), now: Date.UTC(2026, 11, 2) });
    expect(r).toBeDefined();
    expect(allowed).toContain(r!.value);
    expect(JSON.stringify(r)).not.toContain(key as string);
  }, 60_000);
});
