import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { adminApi } from "../api/admin";
import { callsApi } from "../api/calls";
import { createApi } from "../api";
import { loadConfig } from "../env";
import { createGeminiBackend, type GeminiLike } from "../llm/gemini";
import { withFallback } from "../llm/provider";
import { setLogSink } from "../log";
import { call, makeApp, REPO_ROOT, req } from "./helpers";

const KEY = "SEANCE_TEST_KEY_ab12cd34ef56";
const ENV = { MODE: "sandbox", LLM_PROVIDER: "gemini", GEMINI_API_KEY: KEY };

function client(mode: "fail" | "ok"): GeminiLike {
  return {
    models: {
      generateContent: vi.fn(async (r: { config: { responseJsonSchema: { properties: Record<string, unknown> } } }) => {
        if (mode === "fail") throw Object.assign(new Error(`403 API key not valid: ${KEY}; url=https://x/?key=${KEY}`), { status: 403 });
        const props = r.config.responseJsonSchema.properties;
        if ("questionId" in props) return { text: JSON.stringify({ topic: "compliance", questionId: "DOCUMENTS", params: {}, sealedSubject: "NONE" }) };
        return { text: JSON.stringify({ answer: "COMPLIANT", confidence: "high" }) };
      }),
    },
  } as unknown as GeminiLike;
}

async function exercise(mode: "fail" | "ok") {
  const config = loadConfig(ENV, REPO_ROOT);
  const provider = withFallback(createGeminiBackend(config, client(mode)));
  const app = await makeApp({ mode: "sandbox", provider, env: ENV });
  const logs: string[] = [];
  const restore = setLogSink((l) => logs.push(l));
  const api = createApi(app);
  const out: string[] = [];
  const grab = async (res: Response) => {
    out.push(`${res.status} ${[...res.headers].map(([k, v]) => `${k}:${v}`).join(";")} ${await res.text()}`);
  };
  try {
    await grab(await api.calls.post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "k1", wait: true } })));
    await grab(await api.calls.post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@devops quote for 500 users in the EU at 99.9%", source: "web", sourceRef: "k2", wait: true } })));
    await grab(await api.calls.post(req("POST", "/api/calls", { viewer: "@ana", headers: {}, body: { callerJack: "@ana", text: "", source: "web", sourceRef: "k3" } })));
    await grab(await api.calls.list(req("GET", "/api/calls?since=0", { viewer: "@ana" })));
    await grab(await api.calls.state(req("GET", "/api/state", { viewer: "@ana" })));
    await grab(await api.admin.audit(req("GET", "/api/audit", { viewer: "@ana" })));
    await grab(await api.admin.audit(req("GET", "/api/audit", { viewer: "@secops" })));
    await grab(await api.admin.secrets(req("GET", "/api/secrets", { viewer: "@finops" })));
    await grab(await api.admin.settingsGet(req("GET", "/api/settings", { viewer: "@ana" })));
    await grab(await api.admin.settingsPut(req("PUT", "/api/settings", { viewer: "@ana", body: { accessRequestUrl: `https://x/?k=${KEY}` } })));
    await grab(await api.admin.health(req("GET", "/api/health")));
    await grab(await api.admin.demoReset(req("POST", "/api/demo/reset", { token: KEY })));
    await grab(await api.familiar.calls(req("GET", "/api/familiar/calls?jack=@wenn", { token: KEY })));
    await grab(await api.lines.list(req("GET", "/api/lines", { viewer: "@ana" })));
  } finally {
    restore();
  }
  const everything = JSON.stringify([out, logs, app.store.state(), app.store.results.since(0), app.store.answers.all(), app.llm.status()]);
  return { everything, out, logs, app };
}

describe("the Gemini key never leaves the server", () => {
  it("is in no API response, header, log line, ticket, result or health report when Gemini works", async () => {
    const { everything, out } = await exercise("ok");
    expect(out.length).toBeGreaterThan(10);
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain(encodeURIComponent(KEY));
  });

  it("is in none of them when Gemini fails with an error that quotes the key", async () => {
    const { everything, app } = await exercise("fail");
    expect(everything).not.toContain(KEY);
    expect(app.llm.status().lastError).not.toContain(KEY);
  });

  it("an unexpected exception that carries the key becomes a generic 500", async () => {
    const app = await makeApp({ mode: "sandbox", env: ENV });
    vi.spyOn(app.exchange, "accept").mockRejectedValue(new Error(`boom ${KEY}`));
    const logs: string[] = [];
    const restore = setLogSink((l) => logs.push(l));
    const res = await callsApi(app).post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@secops hi", source: "web", sourceRef: "k9" } }));
    restore();
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
  });

  it("the settings and health views never include the key or any token", async () => {
    const app = await makeApp({ mode: "sandbox", env: { ...ENV, DEMO_ADMIN_TOKEN: "demo-token-zzz-123", FAMILIAR_TOKEN_WENN: "familiar-token-zzz-123" } });
    const api = adminApi(app);
    for (const res of [await api.settingsGet(req("GET", "/api/settings")), await api.health(req("GET", "/api/health"))]) {
      const t = await res.text();
      for (const s of [KEY, "demo-token-zzz-123", "familiar-token-zzz-123"]) expect(t).not.toContain(s);
    }
  });

  it("the key is only read in env.ts and the Gemini backend, and never in a NEXT_PUBLIC variable", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "__tests__" || name === "node_modules" || name === ".next") continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|mjs|js)$/.test(name)) files.push(full);
      }
    };
    for (const d of ["server", "app", "core"]) walk(path.join(REPO_ROOT, d));
    const readers = files.filter((f) => /geminiApiKey|GEMINI_API_KEY/.test(readFileSync(f, "utf8"))).map((f) => path.relative(REPO_ROOT, f));
    expect(readers.sort()).toEqual(["server/env.ts", "server/llm/gemini.ts", "server/llm/provider.ts"].sort());
    for (const f of files) expect(readFileSync(f, "utf8")).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(GEMINI|KEY|TOKEN)/);
    expect(readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8")).not.toMatch(/^\s*NEXT_PUBLIC_\w*\s*=/m);
  });

  it("client components never import server code", () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !full.includes(`${path.sep}api${path.sep}`)) {
          const src = readFileSync(full, "utf8");
          if (/^["']use client["']/m.test(src) && /from ["'][./]*\/?(server|core)\//.test(src)) bad.push(full);
        }
      }
    };
    walk(path.join(REPO_ROOT, "app"));
    expect(bad).toEqual([]);
  });
});

