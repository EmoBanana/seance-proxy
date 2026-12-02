import type { CallResult, Person } from "../server/types";

export type { CallResult, Person };

/** A Slack Block Kit block. Only the shapes the bot builds. */
export type Block =
  | { type: "section"; text: { type: "mrkdwn"; text: string } }
  | { type: "actions"; elements: Array<{ type: "button"; text: { type: "plain_text"; text: string }; url: string }> };

export interface Reply {
  /** Plain-text fallback, shown in notifications. */
  text: string;
  blocks: Block[];
}

/** The three Slack calls the bot makes. `index.ts` adapts Bolt's client to this; tests fake it. */
export interface SlackLike {
  postMessage(a: { channel: string; thread_ts: string; text: string; blocks?: Block[] }): Promise<{ ts: string }>;
  update(a: { channel: string; ts: string; text: string; blocks?: Block[] }): Promise<void>;
  postEphemeral(a: { channel: string; user: string; thread_ts?: string; text: string }): Promise<void>;
}

/** What the bot may log: event names, decisions and codes. Never message text, answer values or tokens. */
export interface LogEvent {
  event: string;
  decision?: string;
  code?: string;
  status?: number;
}

export type Logger = (e: LogEvent) => void;
