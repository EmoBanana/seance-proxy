import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../env";
import { createGeminiBackend, type GeminiLike } from "../llm/gemini";
import { withFallback } from "../llm/provider";
import { call, makeApp, REPO_ROOT } from "./helpers";

const PRIMARY = "gemma-4-26b-a4b-it";
const FALLBACK = "gemini-3.5-flash-lite";
const ENV = { MODE: "sandbox", LLM_PROVIDER: "gemini", GEMINI_API_KEY: "test-key-not-real-1234" };

type Role = "parse" | "docs" | "juror";
function gemini(handler: (model: string, role: Role, question: string) => string | Error) {
  const client = {
    models: {
      generateContent: vi.fn(async (r: { model: string; contents: string; config: { responseJsonSchema: { properties: Record<string, unknown> } } }) => {
        const props = r.config.responseJsonSchema.properties;
        const role: Role = "questionId" in props ? "parse" : "confidence" in props ? "docs" : "juror";
        const out = handler(r.model, role, r.contents);
        if (out instanceof Error) throw out;
        return { text: out };
      }),
    },
  };
  return client as typeof client & GeminiLike;
}

async function sandboxApp(client: GeminiLike, env: Record<string, string> = {}) {
  const config = loadConfig({ ...ENV, ...env }, REPO_ROOT);
  const provider = withFallback(createGeminiBackend(config, client));
  return makeApp({ mode: "sandbox", provider, env: { ...ENV, ...env } });
}

const parseTools = JSON.stringify({ topic: "budget", questionId: "budget_left_at_least", params: { category: "tools", amount: 50000, comparison: "above" }, sealedSubject: "NONE" });
const parseDocs = JSON.stringify({ topic: "compliance", questionId: "DOCUMENTS", params: {}, sealedSubject: "NONE" });
const docsOk = JSON.stringify({ answer: "COMPLIANT", confidence: "high" });
const lastDelivered = (app: Awaited<ReturnType<typeof sandboxApp>>) => app.store.state().chain.filter((t) => t.type === "DELIVERED").at(-1)!.payload as Record<string, unknown>;

describe("provider chain: model, fallback model, rules", () => {
  it("the primary model answers: the ticket records it", async () => {
    const app = await sandboxApp(gemini((_m, role) => (role === "parse" ? parseDocs : docsOk)));
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: PRIMARY, parser: PRIMARY });
    expect(lastDelivered(app)).toMatchObject({ agent: PRIMARY, parser: PRIMARY });
    expect(r!.quota).toBeUndefined();
  });

  it("an unparseable Gemma reply goes to the fallback model, for the parser and for the reader", async () => {
    const client = gemini((model, role) => (model === PRIMARY ? "Sure! Here you go: COMPLIANT" : role === "parse" ? parseDocs : docsOk));
    const app = await sandboxApp(client);
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: FALLBACK, parser: FALLBACK });
    expect(lastDelivered(app)).toMatchObject({ agent: FALLBACK, parser: FALLBACK });
    expect(client.models.generateContent.mock.calls.map((c) => c[0].model)).toEqual([PRIMARY, FALLBACK, PRIMARY, FALLBACK]);
  });

  it("an answer outside the allowed answers from the primary is not delivered; the fallback is tried", async () => {
    const app = await sandboxApp(gemini((m, role) => (role === "parse" ? parseDocs : m === PRIMARY ? JSON.stringify({ answer: "YES", confidence: "high" }) : docsOk)));
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ value: "COMPLIANT", agent: FALLBACK });
  });

  it("429 on the primary goes to the fallback model", async () => {
    const app = await sandboxApp(gemini((m, role) => (m === PRIMARY ? Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }) : role === "parse" ? parseDocs : docsOk)));
    expect((await call(app, "@ana", "@secops is our EU environment compliant?"))[0]).toMatchObject({ agent: FALLBACK });
  });

  it("when both models fail the rules agent answers and the ticket says rules", async () => {
    const app = await sandboxApp(gemini(() => new Error("503 unavailable")));
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: "rules", parser: "rules" });
    expect(lastDelivered(app)).toMatchObject({ agent: "rules", parser: "rules" });
    expect(r!.quota).toBeUndefined();
    expect(app.llm.status()).toMatchObject({ lastOk: false });
  });

  it("a table question parsed by the fallback is still answered by code", async () => {
    const app = await sandboxApp(gemini((m) => (m === PRIMARY ? "nope" : parseTools)));
    const [r] = await call(app, "@ben", "@finops is the tools budget above RM50k?");
    expect(r).toMatchObject({ value: "NO", agent: "code", parser: FALLBACK });
    expect(lastDelivered(app)).toMatchObject({ agent: "code", parser: FALLBACK });
  });

  it("health reports the model that answered last", async () => {
    const app = await sandboxApp(gemini((m, role) => (m === PRIMARY ? "bad" : role === "parse" ? parseDocs : docsOk)));
    await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(app.llm.status().lastModel).toBe(FALLBACK);
  });
});

describe("sandbox quota", () => {
  it("over the daily cap the rules answer and the call is marked quota: true", async () => {
    const client = gemini((_m, role) => (role === "parse" ? parseDocs : docsOk));
    const app = await sandboxApp(client, { SANDBOX_LLM_PER_DAY: "0" });
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: "rules", parser: "rules", quota: true });
    expect(lastDelivered(app)).toMatchObject({ agent: "rules", quota: true });
    expect(client.models.generateContent).not.toHaveBeenCalled();
  });

  it("over the per-IP cap, the same", async () => {
    const client = gemini((_m, role) => (role === "parse" ? parseDocs : docsOk));
    const app = await sandboxApp(client, { SANDBOX_LLM_PER_IP_PER_10MIN: "1" });
    const [r] = await app.exchange.placeCall({ callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "q1", ip: "9.9.9.9" });
    // The parser used the one allowed call; the document reader was over the cap and the rules read the file.
    expect(r).toMatchObject({ value: "COMPLIANT", agent: "rules", parser: PRIMARY, quota: true });
    const [other] = await app.exchange.placeCall({ callerJack: "@ana", text: "@secops is APAC compliant?", source: "web", sourceRef: "q2", ip: "8.8.8.8" });
    expect(other).toMatchObject({ parser: PRIMARY, quota: true });
  });

  it("a table question over the quota is parsed by rules and still answered by code, marked quota: true", async () => {
    const app = await sandboxApp(gemini(() => parseTools), { SANDBOX_LLM_PER_DAY: "0" });
    const [r] = await call(app, "@ben", "@finops is the tools budget above RM50k?");
    expect(r).toMatchObject({ value: "NO", agent: "code", parser: "rules", quota: true });
  });

  it("the quota does not apply in local mode", async () => {
    const config = loadConfig({ MODE: "local", LLM_PROVIDER: "gemini", GEMINI_API_KEY: "test-key-not-real-1234", SANDBOX_LLM_PER_DAY: "0" }, REPO_ROOT);
    const provider = withFallback(createGeminiBackend(config, gemini((_m, role) => (role === "parse" ? parseDocs : docsOk))));
    const app = await makeApp({ mode: "local", provider, env: { LLM_PROVIDER: "gemini", GEMINI_API_KEY: "test-key-not-real-1234", SANDBOX_LLM_PER_DAY: "0" } });
    const [r] = await call(app, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ agent: PRIMARY });
    expect(r!.quota).toBeUndefined();
  });

  it("the counters are shown in /api/state in the sandbox", async () => {
    const { callsApi } = await import("../api/calls");
    const { req } = await import("./helpers");
    const app = await sandboxApp(gemini((_m, role) => (role === "parse" ? parseDocs : docsOk)), { SANDBOX_LLM_PER_DAY: "5" });
    await call(app, "@ana", "@secops is our EU environment compliant?");
    const s = await (await callsApi(app).state(req("GET", "/api/state", { viewer: "@ana" }))).json();
    expect(s.status.quotaLeftToday).toBe(3);
  });
});
