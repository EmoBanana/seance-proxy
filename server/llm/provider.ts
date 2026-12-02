import type { Clock, Config } from "../env";
import { secretsOf } from "../env";
import { log, redact } from "../log";
import type { Quota } from "./quota";
import type { CompleteRequest, CompleteResult, Llm, LlmOutcome, Provider } from "./types";

/** One model backend: runs a prompt on one named model and returns the raw JSON text. */
export interface ModelBackend {
  readonly name: "ollama" | "gemini";
  readonly primary: string;
  readonly fallback: string;
  readonly timeoutMs: number;
  run(model: string, system: string, prompt: string, schema: Record<string, unknown>, signal: AbortSignal): Promise<string>;
  ping?(): Promise<boolean>;
}

export class ProviderUnavailable extends Error {
  constructor(readonly causes: string[]) {
    super("No model could answer.");
  }
}

function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error(`timeout after ${ms} ms`));
    }, ms);
  });
  return Promise.race([fn(ctl.signal), timeout]).finally(() => clearTimeout(timer));
}

/**
 * Fallback chain inside one provider: its model, then its fallback model. Every reply is parsed and checked with the
 * request's zod schema; a reply that fails either step counts as a failure of that model. When both fail the caller
 * (the agents) falls back to the rule-based agent.
 */
export function withFallback(backend: ModelBackend): Provider {
  const models = backend.fallback && backend.fallback !== backend.primary ? [backend.primary, backend.fallback] : [backend.primary];
  return {
    name: backend.name,
    ...(backend.ping ? { ping: () => backend.ping!() } : {}),
    async complete<T>(req: CompleteRequest<T>): Promise<CompleteResult<T>> {
      const causes: string[] = [];
      for (const model of models) {
        try {
          const text = await withTimeout(backend.timeoutMs, (signal) => backend.run(model, req.system, req.prompt, req.schema, signal));
          const json = req.check.parse(JSON.parse(stripFence(text)));
          return { json, model };
        } catch (e) {
          causes.push(`${model}: ${e instanceof Error ? e.name : "error"}`);
        }
      }
      throw new ProviderUnavailable(causes);
    },
  };
}

function stripFence(text: string): string {
  const m = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text);
  return m ? (m[1] as string) : text;
}

export interface ProviderDeps {
  ollamaClient?: import("./ollama").OllamaLike;
  geminiClient?: import("./gemini").GeminiLike;
  timeouts?: { ollamaMs?: number; geminiMs?: number };
}

/** Picks the provider from config. `rules` has none: the agents use the rule-based code instead. */
export async function selectProvider(config: Config, deps: ProviderDeps = {}): Promise<Provider | undefined> {
  if (config.provider === "ollama") {
    const { createOllamaBackend } = await import("./ollama");
    return withFallback(createOllamaBackend(config, deps.ollamaClient, deps.timeouts?.ollamaMs));
  }
  if (config.provider === "gemini" && config.geminiApiKey) {
    const { createGeminiBackend } = await import("./gemini");
    return withFallback(createGeminiBackend(config, deps.geminiClient, deps.timeouts?.geminiMs));
  }
  return undefined;
}

export interface LlmDeps {
  config: Config;
  provider: Provider | undefined;
  quota?: Quota;
  clock: Clock;
}

/** What the agents call. Applies the sandbox quota and turns every failure into a value (never an exception). */
export function createLlm({ config, provider, quota }: LlmDeps): Llm {
  const secrets = secretsOf(config);
  const last: { lastModel?: string; lastError?: string; lastOk?: boolean } = {};
  return {
    provider: provider?.name ?? "rules",
    status: () => ({ ...last }),
    async ping() {
      if (!provider?.ping) return last.lastOk ?? null;
      try {
        return await provider.ping();
      } catch {
        return false;
      }
    },
    async complete<T>(req: CompleteRequest<T>, ctx: { ip?: string } = {}): Promise<LlmOutcome<T>> {
      if (!provider) return { ok: false, reason: "NO_PROVIDER" };
      if (quota && config.mode === "sandbox" && provider.name === "gemini" && !quota.take(ctx.ip ?? "unknown")) {
        return { ok: false, reason: "QUOTA" };
      }
      try {
        const r = await provider.complete(req);
        last.lastModel = r.model;
        last.lastOk = true;
        delete last.lastError;
        return { ok: true, json: r.json, model: r.model };
      } catch (e) {
        last.lastOk = false;
        const raw = e instanceof ProviderUnavailable ? e.causes.join("; ") : e instanceof Error ? e.name : "error";
        last.lastError = redact(raw, secrets);
        log({ event: "provider_failed", provider: provider.name, code: last.lastError });
        return { ok: false, reason: "FAILED" };
      }
    },
  };
}
