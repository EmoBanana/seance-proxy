import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { familiarApi } from "../api/familiar";
import { callsApi } from "../api/calls";
import { createApp } from "../app";
import { loadConfig } from "../env";
import type { GeminiLike } from "../llm/gemini";
import { call, fakeClock, makeApp, REPO_ROOT, req } from "./helpers";

// The sandbox must never load these. If any code path imports them, the factory throws and the test fails.
vi.mock("better-sqlite3", () => {
  throw new Error("sandbox mode must not load better-sqlite3");
});
vi.mock("ollama", () => {
  throw new Error("sandbox mode must not load ollama");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a familiar that does not answer", () => {
  const WENN = "wenn-token-123";

  it("a call nobody fetches within 3 minutes becomes NOT_ANSWERING", async () => {
    const app = await makeApp();
    const [r] = await call(app, "@ana", "@wenn is the Client X release on track?");
    expect(r).toMatchObject({ decision: "CONNECT", status: "PENDING" });

    app.fakeClock.advance(3 * 60 * 1000 - 1);
    expect(await app.exchange.familiarCalls("@wenn")).toHaveLength(1);
    expect(app.store.results.get(r!.id)).toMatchObject({ status: "PENDING" });

    app.fakeClock.advance(1);
    const res = await callsApi(app).get(req("GET", `/api/calls/${r!.id}`, { viewer: "@ana" }), { id: r!.id });
    expect((await res.json()).result).toMatchObject({ decision: "NOT_ANSWERING", status: "REFUSED", reply: "@wenn did not answer." });
    expect(await app.exchange.familiarCalls("@wenn")).toEqual([]);
  });

  it("costs nothing, is audited, and a late answer changes nothing", async () => {
    const app = await makeApp();
    const [r] = await call(app, "@ana", "@wenn status?");
    app.fakeClock.advance(4 * 60 * 1000);
    await app.exchange.sweep();
    expect(app.store.state().chain.at(-1)).toMatchObject({ type: "NOT_ANSWERING", payload: { callId: r!.id, to: "@wenn", chargedMillibits: 0, note: "FAMILIAR_TIMEOUT" } });
    expect(app.store.state().lines["line-ana-wenn"]!.spentMillibits).toBe(0);
    const before = JSON.stringify([app.store.state(), app.store.results.since(0)]);
    const late = await familiarApi(app).answer(req("POST", "/api/familiar/answer", { token: WENN, body: { callId: r!.id, value: "LATE" } }));
    expect(late.status).toBe(404);
    expect(JSON.stringify([app.store.state(), app.store.results.since(0)])).toBe(before);
  });

  it("an answer inside the 3 minutes is delivered", async () => {
    const app = await makeApp();
    const [r] = await call(app, "@ana", "@wenn status?");
    app.fakeClock.advance(2 * 60 * 1000);
    const res = await familiarApi(app).answer(req("POST", "/api/familiar/answer", { token: WENN, body: { callId: r!.id, value: "ON_TRACK" } }));
    expect((await res.json()).result).toMatchObject({ decision: "DELIVERED", value: "ON_TRACK" });
  });

  it("the sweep runs when the Familiar polls, too", async () => {
    const app = await makeApp();
    await call(app, "@ana", "@wenn status?");
    app.fakeClock.advance(5 * 60 * 1000);
    const res = await familiarApi(app).calls(req("GET", "/api/familiar/calls?jack=@wenn", { token: WENN }));
    expect((await res.json()).calls).toEqual([]);
  });
});

describe("MODE=sandbox", () => {
  const fetchSpy = () => {
    const f = vi.fn(async () => {
      throw new Error("the sandbox made a network call");
    });
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("runs with no Ollama, no Slack and no database file, and answers with rules when no key is set", async () => {
    const f = fetchSpy();
    const before = readdirSync(REPO_ROOT).sort();
    const app = await createApp({ config: loadConfig({ MODE: "sandbox" }, REPO_ROOT), base: fakeClock() });
    expect(app.store.kind).toBe("memory");
    expect(app.llm.provider).toBe("rules");
    const [r] = await call(app as never, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: "rules" });
    expect(f).not.toHaveBeenCalled();
    expect(readdirSync(REPO_ROOT).sort()).toEqual(before);
    expect(existsSync(path.join(REPO_ROOT, "seance.db"))).toBe(false);
  });

  it("uses the Gemini provider when GEMINI_API_KEY is set", async () => {
    const client = {
      models: {
        generateContent: vi.fn(async (r: { config: { responseJsonSchema: { properties: Record<string, unknown> } } }) => ({
          text: JSON.stringify("questionId" in r.config.responseJsonSchema.properties ? { topic: "compliance", questionId: "DOCUMENTS", params: {}, sealedSubject: "NONE" } : { answer: "COMPLIANT", confidence: "high" }),
        })),
      },
    } as unknown as GeminiLike;
    const config = loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "test-key-not-real-9876" }, REPO_ROOT);
    const app = await createApp({ config, base: fakeClock(), providerDeps: { geminiClient: client } });
    expect(app.llm.provider).toBe("gemini");
    expect(app.store.kind).toBe("memory");
    const [r] = await call(app as never, "@ana", "@secops is our EU environment compliant?");
    expect(r).toMatchObject({ value: "COMPLIANT", agent: "gemma-4-26b-a4b-it", parser: "gemma-4-26b-a4b-it" });
    expect((client.models.generateContent as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2); // parser and reader; the sandbox juror is rule-based
  });

  it("reports rules in /api/health when no key is set, and the Gemini models when it is", async () => {
    const { adminApi } = await import("../api/admin");
    const rules = await createApp({ config: loadConfig({ MODE: "sandbox" }, REPO_ROOT), base: fakeClock() });
    expect(await (await adminApi(rules).health(req("GET", "/api/health"))).json()).toMatchObject({ mode: "sandbox", provider: "rules", models: [] });
    const g = await createApp({ config: loadConfig({ MODE: "sandbox", GEMINI_API_KEY: "test-key-not-real-9876" }, REPO_ROOT), base: fakeClock(), providerDeps: { geminiClient: { models: { generateContent: async () => ({ text: "" }) } } as unknown as GeminiLike } });
    expect(await (await adminApi(g).health(req("GET", "/api/health"))).json()).toMatchObject({ provider: "gemini", models: ["gemma-4-26b-a4b-it", "gemini-3.5-flash-lite"], providerReachable: null });
  });

  it("the sandbox reads only the repo's sample vaults: settings cannot point elsewhere", async () => {
    const { adminApi } = await import("../api/admin");
    const app = await makeApp({ mode: "sandbox" });
    const res = await adminApi(app).settingsPut(req("PUT", "/api/settings", { viewer: "@finops", body: { vaultFolders: { "@finops": "/etc" } } }));
    expect(res.status).toBe(403);
    expect((await app.vaults.get("@finops"))!.folder).toBe(path.join(REPO_ROOT, "vaults", "finops"));
  });
});
