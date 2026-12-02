import { z } from "zod";

export interface BotConfig {
  slackBotToken: string;
  slackAppToken: string;
  /** No trailing slash. */
  exchangeUrl: string;
}

const schema = z.object({
  SLACK_BOT_TOKEN: z.string().trim().min(1),
  SLACK_APP_TOKEN: z.string().trim().min(1),
  EXCHANGE_URL: z.string().trim().min(1).default("http://localhost:3000"),
});

/** Thrown at start-up. The message names the missing variables and never holds a value. */
export class ConfigError extends Error {
  constructor(readonly missing: string[]) {
    super(`Missing environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Set ${missing.length > 1 ? "them" : "it"} in .env (see .env.example).`);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: Record<string, string | undefined>): BotConfig {
  const raw = { ...env };
  if (!raw.EXCHANGE_URL?.trim()) delete raw.EXCHANGE_URL;
  const r = schema.safeParse(raw);
  if (!r.success) {
    const missing = [...new Set(r.error.issues.map((i) => String(i.path[0])))].filter((k) => k === "SLACK_BOT_TOKEN" || k === "SLACK_APP_TOKEN" || k === "EXCHANGE_URL");
    throw new ConfigError(missing);
  }
  return { slackBotToken: r.data.SLACK_BOT_TOKEN, slackAppToken: r.data.SLACK_APP_TOKEN, exchangeUrl: r.data.EXCHANGE_URL.replace(/\/+$/, "") };
}
