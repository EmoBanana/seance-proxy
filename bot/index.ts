// The only file that imports @slack/bolt. Run with `npm run bot`.
import path from "node:path";
import { log as appLog } from "../server/log";
import { ConfigError, loadConfig } from "./config";
import { createExchangeClient } from "./exchange-client";
import { createHandler, type SlackEvent } from "./handler";
import { startHeartbeat } from "./heartbeat";
import { loadPeople } from "./people";
import type { LogEvent, SlackLike } from "./types";

const log = (e: LogEvent): void => appLog({ ...e });

async function main(): Promise<void> {
  // Same .env the web app reads. Variables already set in the shell win. A missing file is fine.
  try {
    process.loadEnvFile(".env");
  } catch {
    /* no .env file */
  }
  let config;
  try {
    config = loadConfig(process.env);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(`Séance bot cannot start. ${e.message}`);
      process.exit(1);
    }
    throw e;
  }

  const { App, LogLevel } = await import("@slack/bolt");
  const app = new App({ token: config.slackBotToken, appToken: config.slackAppToken, socketMode: true, logLevel: LogLevel.WARN });

  const slack: SlackLike = {
    async postMessage(a) {
      const r = await app.client.chat.postMessage({ channel: a.channel, thread_ts: a.thread_ts, text: a.text, ...(a.blocks ? { blocks: a.blocks } : {}) });
      return { ts: String(r.ts) };
    },
    async update(a) {
      await app.client.chat.update({ channel: a.channel, ts: a.ts, text: a.text, ...(a.blocks ? { blocks: a.blocks } : {}) });
    },
    async postEphemeral(a) {
      await app.client.chat.postEphemeral({ channel: a.channel, user: a.user, text: a.text, ...(a.thread_ts ? { thread_ts: a.thread_ts } : {}) });
    },
  };

  const exchange = createExchangeClient({ url: config.exchangeUrl });
  const people = loadPeople(path.join(process.cwd(), "data", "people.json"));
  const handler = createHandler({ slack, exchange, people, exchangeUrl: config.exchangeUrl, now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), log });

  const run = (event: SlackEvent) =>
    handler.handle(event).catch((e: unknown) => log({ event: "handler_error", code: e instanceof Error ? e.name : "Error" }));

  app.event("message", async ({ event, body }) => {
    const m = event as unknown as Omit<SlackEvent, "type" | "event_id">;
    void run({ ...m, type: "message", event_id: (body as { event_id?: string }).event_id });
  });
  app.event("app_mention", async ({ event, body }) => {
    const m = event as unknown as Omit<SlackEvent, "type" | "event_id">;
    void run({ ...m, type: "app_mention", event_id: (body as { event_id?: string }).event_id });
  });

  await app.start();
  log({ event: "bot_started" });
  const stopHeartbeat = startHeartbeat({ exchange, log });

  const shutdown = () => {
    stopHeartbeat();
    void app.stop().finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e: unknown) => {
  console.error(`Séance bot failed: ${e instanceof Error ? e.name : "Error"}`);
  process.exit(1);
});
