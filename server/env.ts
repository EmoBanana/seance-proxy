import { z } from "zod";

export type Mode = "local" | "sandbox";
export type ProviderName = "ollama" | "gemini" | "rules";
/** Who runs the advisory juror: the rule-based heuristic (default) or the model (opt-in with JUROR=model). */
export type JurorMode = "rules" | "model";

export interface Config {
  mode: Mode;
  provider: ProviderName;
  juror: JurorMode;
  root: string;
  dbPath: string;
  ollamaHost: string;
  ollamaModel: string;
  ollamaFallbackModel: string;
  geminiApiKey: string | undefined;
  geminiModel: string;
  geminiFallbackModel: string;
  perIpPer10Min: number;
  perDay: number;
  /** Bearer token per personal jack, from FAMILIAR_TOKEN_<NAME>. */
  familiarTokens: Record<string, string>;
  demoAdminToken: string | undefined;
  accessRequestUrl: string | undefined;
}

const num = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v && /^\d+$/.test(v) ? Number(v) : fallback));

const schema = z.object({
  MODE: z.enum(["local", "sandbox"]).catch("local"),
  LLM_PROVIDER: z.enum(["ollama", "gemini", "rules"]).optional().catch(undefined),
  JUROR: z.enum(["rules", "model"]).catch("rules"),
  DB_PATH: z.string().min(1).catch("./seance.db"),
  OLLAMA_HOST: z.string().min(1).catch("http://127.0.0.1:11434"),
  OLLAMA_MODEL: z.string().min(1).catch("gemma4:26b"),
  OLLAMA_FALLBACK_MODEL: z.string().min(1).catch("gemma4:12b"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().min(1).catch("gemma-4-26b-a4b-it"),
  GEMINI_FALLBACK_MODEL: z.string().min(1).catch("gemini-3.5-flash-lite"),
  SANDBOX_LLM_PER_IP_PER_10MIN: num(20),
  SANDBOX_LLM_PER_DAY: num(400),
  DEMO_ADMIN_TOKEN: z.string().optional(),
  ACCESS_REQUEST_URL: z.string().optional(),
});

/** Parses the environment once, with the defaults from tech.md. Empty strings count as unset. */
export function loadConfig(env: Record<string, string | undefined> = process.env, root: string = process.cwd()): Config {
  const clean: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) clean[k] = v === "" ? undefined : v;
  // Vercel has no writable disk for sqlite: default to the in-memory sandbox unless MODE is set.
  if (clean.VERCEL && !clean.MODE) clean.MODE = "sandbox";
  const p = schema.parse(clean);
  const key = p.GEMINI_API_KEY?.trim() || undefined;
  let provider: ProviderName;
  if (p.LLM_PROVIDER) provider = p.LLM_PROVIDER;
  else if (p.MODE === "local") provider = "ollama";
  else provider = key ? "gemini" : "rules";
  if (provider === "gemini" && !key) provider = "rules";
  // No ollama daemon on Vercel.
  if (clean.VERCEL && provider === "ollama") provider = key ? "gemini" : "rules";

  const familiarTokens: Record<string, string> = {};
  for (const [k, v] of Object.entries(clean)) {
    const m = /^FAMILIAR_TOKEN_([A-Z0-9_]+)$/.exec(k);
    if (m && v) familiarTokens[`@${(m[1] as string).toLowerCase()}`] = v;
  }
  return {
    mode: p.MODE,
    provider,
    juror: p.JUROR,
    root,
    dbPath: p.DB_PATH,
    ollamaHost: p.OLLAMA_HOST,
    ollamaModel: p.OLLAMA_MODEL,
    ollamaFallbackModel: p.OLLAMA_FALLBACK_MODEL,
    geminiApiKey: key,
    geminiModel: p.GEMINI_MODEL,
    geminiFallbackModel: p.GEMINI_FALLBACK_MODEL,
    perIpPer10Min: p.SANDBOX_LLM_PER_IP_PER_10MIN,
    perDay: p.SANDBOX_LLM_PER_DAY,
    familiarTokens,
    demoAdminToken: p.DEMO_ADMIN_TOKEN,
    accessRequestUrl: p.ACCESS_REQUEST_URL,
  };
}

/** Time and IDs are injected so tests control them (core/ never reads the clock either). */
export interface Clock {
  now(): number;
  newId(): string;
}

export function systemClock(): Clock {
  let n = 0;
  return {
    now: () => Date.now(),
    newId: () => `c${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 8)}`,
  };
}

/** Values that must never reach a log line, a response or an error message. */
export function secretsOf(config: Config): string[] {
  return [config.geminiApiKey, config.demoAdminToken, ...Object.values(config.familiarTokens)].filter((s): s is string => !!s);
}
