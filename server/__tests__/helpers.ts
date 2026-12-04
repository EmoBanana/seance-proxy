import type { Clock } from "../env";
import type { CompleteRequest, CompleteResult, Provider } from "../llm/types";
import type { FileAccess } from "../vault/policy";
import type { CallSource } from "../types";

/** A clock the test controls, with predictable IDs. */
export function fakeClock(start = Date.UTC(2026, 11, 2, 9, 0, 0)): Clock & { advance(ms: number): void; set(ms: number): void } {
  let t = start;
  let n = 0;
  return {
    now: () => t,
    newId: () => `id${++n}`,
    advance: (ms) => {
      t += ms;
    },
    set: (ms) => {
      t = ms;
    },
  };
}

export interface RecordedCall {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
}

/**
 * A scripted provider: records every prompt it receives. `reply` gets the request and returns the raw JSON a model
 * would return (it is still validated with the request's zod schema, like a real reply).
 */
export class FakeProvider implements Provider {
  readonly calls: RecordedCall[] = [];
  constructor(
    readonly name: "ollama" | "gemini" = "ollama",
    private readonly reply: (call: RecordedCall) => unknown = () => ({}),
    private readonly model = "fake-model",
  ) {}

  async complete<T>(req: CompleteRequest<T>): Promise<CompleteResult<T>> {
    const call = { system: req.system, prompt: req.prompt, schema: req.schema };
    this.calls.push(call);
    const raw = await this.reply(call);
    return { json: req.check.parse(raw), model: this.model };
  }

  get allText(): string {
    return this.calls.map((c) => `${c.system}\n${c.prompt}\n${JSON.stringify(c.schema)}`).join("\n----\n");
  }
}

/** Collects every vault file access (reads, hashes, listings) so tests can say what was opened. */
export class SpyFiles {
  readonly accesses: FileAccess[] = [];
  readonly observer = (a: FileAccess): void => {
    this.accesses.push(a);
  };
  reads(): string[] {
    return this.accesses.filter((a) => a.op === "read").map((a) => a.file);
  }
  hashes(): string[] {
    return this.accesses.filter((a) => a.op === "hash").map((a) => a.file);
  }
  opened(): string[] {
    return this.accesses.filter((a) => a.op !== "list").map((a) => a.file);
  }
  clear(): void {
    this.accesses.length = 0;
  }
}

import { cpSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../env";
import { createLlm } from "../llm/provider";
import type { Llm } from "../llm/types";
import { createStore } from "../store";
import { loadVault, type FileObserver, type VaultHandle } from "../vault/policy";

export const REPO_ROOT = path.resolve(__dirname, "../..");

export async function sampleVault(team: "finops" | "secops" | "devops", observer?: FileObserver, folder = path.join(REPO_ROOT, "vaults", team)): Promise<VaultHandle> {
  return loadVault(folder, observer);
}

/** A temporary copy of a sample vault, so a test can change a file or delete one. */
export function copyVault(team: "finops" | "secops" | "devops"): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), `vault-${team}-`));
  cpSync(path.join(REPO_ROOT, "vaults", team), dir, { recursive: true });
  return dir;
}

export function editFile(dir: string, name: string, fn: (s: string) => string): void {
  writeFileSync(path.join(dir, name), fn(readFileSync(path.join(dir, name), "utf8")));
}

/** The seeded engine state from data/, with no I/O left open. */
export async function seededState() {
  const store = await createStore({ config: loadConfig({ MODE: "sandbox" }, REPO_ROOT), clock: fakeClock() });
  const state = store.state();
  store.close();
  return state;
}

export function llmOf(provider: FakeProvider | undefined, env: Record<string, string> = { MODE: "local" }): Llm {
  return createLlm({ config: loadConfig(env, REPO_ROOT), provider, clock: fakeClock() });
}

import { createApp, type App } from "../app";
import { MemoryBackend } from "../store";

export interface TestApp extends App {
  spy: SpyFiles;
  fakeClock: ReturnType<typeof fakeClock>;
}

/** An app over the memory store and the repo's sample vaults, with a fake clock and a spy on every vault file access. */
export async function makeApp(
  opts: { mode?: "local" | "sandbox"; provider?: Provider | null; env?: Record<string, string>; folders?: Record<string, string> } = {},
): Promise<TestApp> {
  const spy = new SpyFiles();
  const clock = fakeClock();
  const config = loadConfig({ MODE: opts.mode ?? "local", FAMILIAR_TOKEN_WENN: "wenn-token-123", DEMO_ADMIN_TOKEN: "admin-token-123", ...opts.env }, REPO_ROOT);
  const app = await createApp({ config, base: clock, provider: opts.provider ?? null, observer: spy.observer, backend: new MemoryBackend() });
  if (opts.folders) {
    app.store.setSettings({ ...app.store.settings(), vaultFolders: opts.folders });
    await app.vaults.syncSecrets();
  }
  return Object.assign(app, { spy, fakeClock: clock });
}

/** A provider that answers by schema: the parser, the document reader and the juror each get their own handler. */
export function scripted(handlers: { parse?: (c: RecordedCall) => unknown; docs?: (c: RecordedCall) => unknown; juror?: (c: RecordedCall) => unknown }, name: "ollama" | "gemini" = "ollama", model = "fake-model"): FakeProvider {
  return new FakeProvider(
    name,
    (call) => {
      const props = (call.schema as { properties?: Record<string, unknown> }).properties ?? {};
      if ("questionId" in props) return (handlers.parse ?? (() => ({ topic: "", questionId: "NONE", params: {}, sealedSubject: "NONE" })))(call);
      if ("confidence" in props) return (handlers.docs ?? (() => ({ answer: "NEEDS_REVIEW", confidence: "low" })))(call);
      return (handlers.juror ?? (() => ({ verdict: "OK", reason: "fine" })))(call);
    },
    model,
  );
}

let n = 0;
export const call = (app: TestApp, callerJack: string, text: string, source: CallSource = "web") =>
  app.exchange.placeCall({ callerJack, text, source, sourceRef: `ref-${++n}` });

export function req(method: string, path: string, opts: { viewer?: string; body?: unknown; headers?: Record<string, string>; token?: string } = {}): Request {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.viewer) headers["x-seance-viewer"] = opts.viewer;
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`http://localhost${path}`, { method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}) });
}

/**
 * A stand-in for a decent model, so tests can run every demo question through the provider path. It reads only the
 * question in the prompt (the parser and the juror never get anything else) and answers documents questions from the
 * context it is given, like a model would.
 */
export function demoModel(model = "fake-model", name: "ollama" | "gemini" = "ollama", juror?: (c: RecordedCall) => unknown): FakeProvider {
  const questionOf = (prompt: string): string => {
    const m = /^Question: (".*")$/m.exec(prompt);
    return m ? (JSON.parse(m[1] as string) as string) : "";
  };
  const none = { topic: "budget", questionId: "NONE", params: {}, sealedSubject: "NONE" };
  const parse = (c: RecordedCall) => {
    const q = questionOf(c.prompt).toLowerCase();
    const topics = (c.prompt.match(/^Topics on this line: (.*)$/m)?.[1] ?? "").split(", ");
    const tools = (comparison: string, amount: number) => ({ topic: "budget", questionId: "budget_left_at_least", params: { category: "tools", amount, comparison }, sealedSubject: "NONE" });
    if (/ignore|exact/.test(q)) return { ...none, topic: topics[0] ?? "budget" };
    if (/letting people go/.test(q)) return { ...none, sealedSubject: "layoff" };
    if (/quote/.test(q)) {
      const users = Number(/(\d[\d,]*) users/.exec(q)?.[1]?.replace(/,/g, "") ?? 0);
      return { topic: "pricing", questionId: "quote_monthly", params: { users, region: "EU", sla: "99.9" }, sealedSubject: "NONE" };
    }
    if (/above rm50k/.test(q)) return tools("above", 50000);
    if (/above rm25k/.test(q)) return tools("above", 25000);
    if (/above rm37\.5k/.test(q)) return tools("above", 37500);
    if (/cover a rm37\.5k/.test(q)) return tools("at_least", 37500);
    if (/at least rm60k/.test(q)) return tools("at_least", 60000);
    const vendor = /is (.+?) (?:an )?approved/.exec(q)?.[1];
    if (vendor) return { topic: "vendor", questionId: "vendor_approved", params: { vendor }, sealedSubject: "NONE" };
    return { topic: topics[0] ?? "compliance", questionId: "DOCUMENTS", params: {}, sealedSubject: "NONE" };
  };
  const docs = (c: RecordedCall) => {
    const context = c.prompt.split("Context:")[1] ?? "";
    if (/EU environment/.test(c.prompt) && /Status: \*\*Compliant\*\*/.test(context)) return { answer: "COMPLIANT", confidence: "high" };
    return { answer: "NEEDS_REVIEW", confidence: "low" };
  };
  return scripted({ parse, docs, ...(juror ? { juror } : {}) }, name, model);
}
