import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the built app the way Vercel does: VERCEL=1, no MODE, no GEMINI_API_KEY, no LLM_PROVIDER.
 * It must come up in sandbox mode (in-memory store, rules provider) and answer the API with 200.
 */
const ROOT = path.resolve(__dirname, "..");
const DIST = ".next-vercel";
const PORT = 3217;
const BASE = `http://127.0.0.1:${PORT}`;

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, VERCEL: "1", SEANCE_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1" };
  for (const k of ["MODE", "LLM_PROVIDER", "GEMINI_API_KEY", "DB_PATH", "PORT"]) delete env[k];
  return env;
}

let server: ChildProcess | undefined;
let log = "";

async function waitUp(): Promise<void> {
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).status > 0) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`app did not start\n${log}`);
}

describe("the app on Vercel without MODE", () => {
  beforeAll(async () => {
    rmSync(path.join(ROOT, DIST), { recursive: true, force: true });
    execFileSync("npx", ["next", "build"], { cwd: ROOT, stdio: "pipe", timeout: 250_000, env: cleanEnv() });
    server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env: cleanEnv() });
    server.stdout?.on("data", (d) => (log += d));
    server.stderr?.on("data", (d) => (log += d));
    await waitUp();
  });

  afterAll(() => {
    server?.kill("SIGTERM");
    rmSync(path.join(ROOT, DIST), { recursive: true, force: true });
  });

  it("/api/health is 200 in sandbox mode with the rules provider", async () => {
    const res = await fetch(`${BASE}/api/health`);
    expect(res.status, log).toBe(200);
    expect(JSON.stringify(await res.json())).not.toContain("INTERNAL");
  });

  it("/api/state is 200", async () => {
    const res = await fetch(`${BASE}/api/state`);
    expect(res.status, log).toBe(200);
    expect(await res.json()).toBeTypeOf("object");
  });

  it("a room keeps its cookie and epoch through a write and a read, with the Runtime Cache client loaded", async () => {
    const first = await fetch(`${BASE}/api/state`);
    const cookie = /seance_room=[^;]+/.exec(first.headers.get("set-cookie") ?? "")?.[0];
    expect(cookie, log).toBeDefined();
    const { epoch } = (await first.json()) as { epoch: string };
    const headers = { cookie: cookie as string, "x-seance-viewer": "@ben", "content-type": "application/json" };
    const rung = await fetch(`${BASE}/api/calls`, { method: "POST", headers, body: JSON.stringify({ callerJack: "@ben", text: "@finops is the Q4 tools budget above RM50k?", source: "web", sourceRef: "vercel-1", wait: true }) });
    expect(rung.status, log).toBe(200);
    expect(rung.headers.get("set-cookie")).toBeNull();
    const state = await fetch(`${BASE}/api/state`, { headers });
    expect(state.headers.get("set-cookie")).toBeNull();
    expect(((await state.json()) as { epoch: string }).epoch).toBe(epoch);
    const calls = (await (await fetch(`${BASE}/api/calls?since=0`, { headers })).json()) as { results: unknown[] };
    expect(calls.results).toHaveLength(1);
    expect(log).not.toContain("room_cache_error");
  });

  it("unknown paths are 404 and wrong methods are 405", async () => {
    expect((await fetch(`${BASE}/api/nope`)).status).toBe(404);
    expect((await fetch(`${BASE}/api/health`, { method: "POST" })).status).toBe(405);
  });
});
