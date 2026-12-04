import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadConfig } from "../env";
import { createGeminiBackend, type GeminiLike } from "../llm/gemini";
import { createOllamaBackend, type OllamaLike } from "../llm/ollama";
import { createLlm, ProviderUnavailable, selectProvider, withFallback } from "../llm/provider";
import { createQuota } from "../llm/quota";
import { fakeClock } from "./helpers";

const check = z.object({ answer: z.enum(["YES", "NO"]) });
const schema = { type: "object", properties: { answer: { enum: ["YES", "NO"] } } };
const req = { system: "sys", prompt: "p", schema, check };

function ollamaClient(handler: (model: string) => Promise<string>): OllamaLike & { chat: ReturnType<typeof vi.fn> } {
  return {
    chat: vi.fn(async (r: { model: string }) => ({ message: { content: await handler(r.model) } })),
    list: vi.fn(async () => ({ models: [] })),
  } as never;
}
function geminiClient(handler: (model: string, config: Record<string, unknown>) => Promise<string>): GeminiLike & { models: { generateContent: ReturnType<typeof vi.fn> } } {
  return { models: { generateContent: vi.fn(async (r: { model: string; config: Record<string, unknown> }) => ({ text: await handler(r.model, r.config) })) } } as never;
}

describe("configuration", () => {
  it("defaults: ollama in local mode, gemini in sandbox with a key, rules otherwise", () => {
    expect(loadConfig({ MODE: "local" }).provider).toBe("ollama");
    expect(loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "k-123456" }).provider).toBe("gemini");
    expect(loadConfig({ MODE: "sandbox" }).provider).toBe("rules");
    expect(loadConfig({ MODE: "sandbox", LLM_PROVIDER: "gemini" }).provider).toBe("rules");
    expect(loadConfig({ MODE: "local", LLM_PROVIDER: "rules" }).provider).toBe("rules");
  });
  it("uses the documented model defaults", () => {
    const c = loadConfig({});
    expect([c.ollamaModel, c.ollamaFallbackModel, c.geminiModel, c.geminiFallbackModel, c.perIpPer10Min, c.perDay]).toEqual([
      "gemma4:26b", "gemma4:12b", "gemma-4-26b-a4b-it", "gemini-3.5-flash-lite", 20, 400,
    ]);
  });
  it("reads familiar tokens per jack", () => {
    expect(loadConfig({ FAMILIAR_TOKEN_WENN: "abc" }).familiarTokens).toEqual({ "@wenn": "abc" });
  });
  it("selectProvider returns nothing for rules", async () => {
    expect(await selectProvider(loadConfig({ LLM_PROVIDER: "rules" }))).toBeUndefined();
  });
});

describe("ollama provider", () => {
  const config = loadConfig({ MODE: "local" });
  it("sends the schema in format with temperature 0 and reports the model", async () => {
    const client = ollamaClient(async () => '{"answer":"YES"}');
    const p = withFallback(createOllamaBackend(config, client));
    const r = await p.complete(req);
    expect(r).toEqual({ json: { answer: "YES" }, model: "gemma4:26b" });
    const sent = client.chat.mock.calls[0]![0];
    expect(sent.format).toEqual(schema);
    expect(sent.options).toEqual({ temperature: 0 });
    expect(sent.messages[0]).toEqual({ role: "system", content: "sys" });
  });
  it("turns thinking off on every request, the fallback model included", async () => {
    const client = ollamaClient(async (m) => {
      if (m === "gemma4:26b") throw new Error('model "gemma4:26b" not found');
      return '{"answer":"NO"}';
    });
    await withFallback(createOllamaBackend(config, client)).complete(req);
    expect(client.chat).toHaveBeenCalledTimes(2);
    for (const [sent] of client.chat.mock.calls) expect(sent.think).toBe(false);
  });
  it("falls back to the fallback model when the first is missing", async () => {
    const client = ollamaClient(async (m) => {
      if (m === "gemma4:26b") throw new Error('model "gemma4:26b" not found');
      return '{"answer":"NO"}';
    });
    const r = await withFallback(createOllamaBackend(config, client)).complete(req);
    expect(r.model).toBe("gemma4:12b");
  });
  it("falls back on a timeout", async () => {
    const client = ollamaClient((m) => (m === "gemma4:26b" ? new Promise(() => {}) : Promise.resolve('{"answer":"NO"}')));
    const r = await withFallback(createOllamaBackend(config, client, 20)).complete(req);
    expect(r.model).toBe("gemma4:12b");
  });
  it("throws ProviderUnavailable when both fail", async () => {
    const client = ollamaClient(async () => {
      throw new Error("connect ECONNREFUSED");
    });
    await expect(withFallback(createOllamaBackend(config, client)).complete(req)).rejects.toBeInstanceOf(ProviderUnavailable);
    expect(client.chat).toHaveBeenCalledTimes(2);
  });
  it("pings through list", async () => {
    expect(await createOllamaBackend(config, ollamaClient(async () => "")).ping!()).toBe(true);
  });
});

describe("gemini provider", () => {
  const config = loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "key-key-key" });
  it("calls generateContent with the required config", async () => {
    const client = geminiClient(async () => '{"answer":"YES"}');
    const r = await withFallback(createGeminiBackend(config, client)).complete(req);
    expect(r.model).toBe("gemma-4-26b-a4b-it");
    const sent = client.models.generateContent.mock.calls[0]![0];
    expect(sent.contents).toBe("p");
    expect(sent.config).toMatchObject({
      systemInstruction: "sys",
      responseMimeType: "application/json",
      responseJsonSchema: schema,
      temperature: 0,
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    });
  });
  it("falls back when the reply does not parse", async () => {
    const client = geminiClient(async (m) => (m === "gemma-4-26b-a4b-it" ? "not json at all" : '{"answer":"NO"}'));
    expect((await withFallback(createGeminiBackend(config, client)).complete(req)).model).toBe("gemini-3.5-flash-lite");
  });
  it("falls back when the reply is outside the schema", async () => {
    const client = geminiClient(async (m) => (m === "gemma-4-26b-a4b-it" ? '{"answer":"MAYBE"}' : '{"answer":"NO"}'));
    expect((await withFallback(createGeminiBackend(config, client)).complete(req)).model).toBe("gemini-3.5-flash-lite");
  });
  it("falls back on 429", async () => {
    const client = geminiClient(async (m) => {
      if (m === "gemma-4-26b-a4b-it") throw Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
      return '{"answer":"YES"}';
    });
    expect((await withFallback(createGeminiBackend(config, client)).complete(req)).model).toBe("gemini-3.5-flash-lite");
  });
  it("falls back on a timeout", async () => {
    const client = geminiClient((m) => (m === "gemma-4-26b-a4b-it" ? new Promise(() => {}) : Promise.resolve('{"answer":"YES"}')));
    expect((await withFallback(createGeminiBackend(config, client, 20)).complete(req)).model).toBe("gemini-3.5-flash-lite");
  });
  it("retries once without thinking when the model rejects it", async () => {
    const client = geminiClient(async (_m, cfg) => {
      if (cfg.thinkingConfig) throw new Error("Thinking is not supported for this model");
      return '{"answer":"YES"}';
    });
    const r = await withFallback(createGeminiBackend(config, client)).complete(req);
    expect(r.model).toBe("gemma-4-26b-a4b-it");
    expect(client.models.generateContent).toHaveBeenCalledTimes(2);
  });
});

describe("createLlm", () => {
  it("returns NO_PROVIDER for rules", async () => {
    const llm = createLlm({ config: loadConfig({ LLM_PROVIDER: "rules" }), provider: undefined, clock: fakeClock() });
    expect(await llm.complete(req)).toEqual({ ok: false, reason: "NO_PROVIDER" });
  });
  it("turns failures into values and never keeps the key", async () => {
    const config = loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "key-key-key" });
    const client = geminiClient(async () => {
      throw new Error("bad request key-key-key");
    });
    const llm = createLlm({ config, provider: withFallback(createGeminiBackend(config, client)), clock: fakeClock() });
    expect(await llm.complete(req)).toEqual({ ok: false, reason: "FAILED" });
    expect(JSON.stringify(llm.status())).not.toContain("key-key-key");
  });
  it("applies the quota only in sandbox with gemini", async () => {
    const clock = fakeClock();
    const sandbox = loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "key-key-key" });
    const client = geminiClient(async () => '{"answer":"YES"}');
    const quota = createQuota({ perIpPer10Min: 1, perDay: 10, clock });
    const llm = createLlm({ config: sandbox, provider: withFallback(createGeminiBackend(sandbox, client)), quota, clock });
    expect((await llm.complete(req, { ip: "1.1.1.1" })).ok).toBe(true);
    expect(await llm.complete(req, { ip: "1.1.1.1" })).toEqual({ ok: false, reason: "QUOTA" });
    expect((await llm.complete(req, { ip: "2.2.2.2" })).ok).toBe(true);

    const local = loadConfig({ MODE: "local" });
    const q2 = createQuota({ perIpPer10Min: 0, perDay: 0, clock });
    const llm2 = createLlm({ config: local, provider: withFallback(createOllamaBackend(local, ollamaClient(async () => '{"answer":"NO"}'))), quota: q2, clock });
    expect((await llm2.complete(req)).ok).toBe(true);
  });
});

describe("quota", () => {
  it("allows N per IP per 10 minutes", () => {
    const clock = fakeClock();
    const q = createQuota({ perIpPer10Min: 2, perDay: 100, clock });
    expect([q.take("a"), q.take("a"), q.take("a")]).toEqual([true, true, false]);
    clock.advance(10 * 60 * 1000);
    expect(q.take("a")).toBe(true);
  });
  it("allows N per day across IPs and resets the next day", () => {
    const clock = fakeClock();
    const q = createQuota({ perIpPer10Min: 100, perDay: 3, clock });
    expect([q.take("a"), q.take("b"), q.take("c"), q.take("d")]).toEqual([true, true, true, false]);
    expect(q.remainingToday()).toBe(0);
    clock.advance(24 * 3600 * 1000);
    expect(q.take("a")).toBe(true);
  });
  it("does not count a refused call", () => {
    const q = createQuota({ perIpPer10Min: 1, perDay: 2, clock: fakeClock() });
    q.take("a");
    q.take("a");
    expect(q.remainingToday()).toBe(1);
  });
});
