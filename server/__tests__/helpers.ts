import type { Clock } from "../env";
import type { CompleteRequest, CompleteResult, Provider } from "../llm/types";
import type { FileAccess } from "../vault/policy";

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
