import { createDedupe, type Dedupe } from "./dedupe";
import { NoTarget, SwitchboardDown, UnknownCaller, type ExchangeClient, type LineInfo } from "./exchange-client";
import { formatDown, formatNotAnswering, formatPending, formatResult, NO_JACK_TEXT, type FormatContext } from "./format";
import { slackUserMap } from "./people";
import { findSlackTargets } from "./targets";
import type { CallResult, Logger, Person, Reply, SlackLike } from "./types";

export const POLL_EVERY_MS = 2_000;
export const POLL_FOR_MS = 10 * 60 * 1000;

/** A Slack `message` or `app_mention` event, plus the `event_id` from the envelope. */
export interface SlackEvent {
  type: "message" | "app_mention";
  event_id?: string | undefined;
  channel: string;
  user?: string | undefined;
  text?: string | undefined;
  ts: string;
  thread_ts?: string | undefined;
  bot_id?: string | undefined;
  subtype?: string | undefined;
}

export interface HandlerDeps {
  slack: SlackLike;
  exchange: ExchangeClient;
  people: readonly Person[];
  exchangeUrl: string;
  now(): number;
  sleep(ms: number): Promise<void>;
  log: Logger;
  weekday?: (ms: number) => string;
  dedupe?: Dedupe;
}

export function createHandler(deps: HandlerDeps) {
  const { slack, exchange, people, log } = deps;
  const dedupe = deps.dedupe ?? createDedupe(deps.now);
  const nameOf = (jack: string) => people.find((p) => p.jack === jack)?.name ?? jack;

  const ctxFor = (line?: LineInfo): FormatContext => ({
    nameOf,
    exchangeUrl: deps.exchangeUrl,
    line,
    ...(deps.weekday ? { weekday: deps.weekday } : {}),
  });

  async function lineFor(r: CallResult): Promise<LineInfo | undefined> {
    if (!r.lineId || (r.decision !== "DELIVERED" && r.decision !== "DEAD_LINE")) return undefined;
    try {
      return (await exchange.getLines()).find((l) => l.id === r.lineId);
    } catch (e) {
      log({ event: "lines_unavailable", code: e instanceof SwitchboardDown ? e.code : "UNEXPECTED" });
      return undefined;
    }
  }

  async function replyFor(r: CallResult): Promise<Reply> {
    log({ event: "reply", decision: r.decision });
    return formatResult(r, ctxFor(await lineFor(r)));
  }

  /** Polls a pending call and edits the same message when it settles, or when the 10 minutes are over. */
  async function waitFor(r: CallResult, channel: string, ts: string): Promise<void> {
    const deadline = deps.now() + POLL_FOR_MS;
    while (deps.now() < deadline) {
      await deps.sleep(POLL_EVERY_MS);
      try {
        const next = await exchange.getCall(r.id);
        if (next.status !== "PENDING") {
          const out = await replyFor(next);
          await slack.update({ channel, ts, text: out.text, blocks: out.blocks });
          return;
        }
      } catch (e) {
        log({ event: "poll_error", code: e instanceof SwitchboardDown ? e.code : "UNEXPECTED" });
      }
    }
    log({ event: "familiar_timeout" });
    const out = formatNotAnswering(nameOf(r.to));
    await slack.update({ channel, ts, text: out.text, blocks: out.blocks });
  }

  async function handle(e: SlackEvent): Promise<void> {
    // Ignore bots, edits and every other subtype, and anything without an author or text.
    if (e.bot_id || e.subtype || !e.user || !e.text) return;
    // Cheap filter: a message that tags nobody never reaches the dedupe table.
    if (!/@|<!subteam/.test(e.text)) return;

    const sourceRef = e.event_id ?? `${e.channel}:${e.ts}`;
    // One Slack message can arrive as `message` and `app_mention` (two event IDs), and Slack retries events.
    const first = dedupe.claim(`event:${sourceRef}`);
    const firstMsg = dedupe.claim(`msg:${e.channel}:${e.ts}`);
    if (!first || !firstMsg) return;

    const thread_ts = e.thread_ts ?? e.ts;
    let slackUsers: Record<string, string> = {};
    try {
      slackUsers = (await exchange.getSettings()).slackUsers;
    } catch (err) {
      log({ event: "settings_unavailable", code: err instanceof SwitchboardDown ? err.code : "UNEXPECTED" });
    }

    const caller = slackUserMap(people, { slackUsers }).get(e.user);
    const anyTarget = findSlackTargets(e.text, { people, slackUsers, caller: caller ?? "" });
    if (anyTarget.targets.length === 0) return;

    const noJack = () => slack.postEphemeral({ channel: e.channel, user: e.user as string, thread_ts, text: NO_JACK_TEXT });
    if (!caller) {
      log({ event: "unknown_caller" });
      await noJack();
      return;
    }
    const { text, targets } = findSlackTargets(e.text, { people, slackUsers, caller });
    if (targets.length === 0) return;

    let results: CallResult[];
    try {
      results = (await exchange.placeCall({ callerJack: caller, text, sourceRef })).results;
    } catch (err) {
      if (err instanceof UnknownCaller) {
        log({ event: "unknown_caller" });
        await noJack();
        return;
      }
      if (err instanceof NoTarget) return;
      log({ event: "switchboard_down", code: err instanceof SwitchboardDown ? err.code : "UNEXPECTED" });
      const out = formatDown();
      await slack.postMessage({ channel: e.channel, thread_ts, text: out.text, blocks: out.blocks });
      return;
    }

    // Post every reply first, in the Exchange's order, so a slow familiar never delays another target.
    const waiting: Array<Promise<void>> = [];
    for (const r of results) {
      if (r.status === "PENDING") {
        log({ event: "reply", decision: "PENDING" });
        const out = formatPending(nameOf(r.to));
        const { ts } = await slack.postMessage({ channel: e.channel, thread_ts, text: out.text, blocks: out.blocks });
        waiting.push(waitFor(r, e.channel, ts).catch(() => log({ event: "update_error" })));
        continue;
      }
      const out = await replyFor(r);
      await slack.postMessage({ channel: e.channel, thread_ts, text: out.text, blocks: out.blocks });
    }
    await Promise.all(waiting);
  }

  return { handle };
}

export type Handler = ReturnType<typeof createHandler>;
