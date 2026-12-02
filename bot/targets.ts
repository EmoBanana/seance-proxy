import { findTargets } from "../server/mentions";
import { slackUserMap } from "./people";
import type { Person } from "./types";

const GROUP = /<!subteam\^[A-Z0-9]+(?:\|([^>]*))?>/g;

/** Slack writes a user-group mention as `<!subteam^S123|@handle>`. Replace it with `@handle` so the bot and the Exchange find the same targets. */
export function normaliseGroupMentions(text: string): string {
  return text.replace(GROUP, (_all, label: string | undefined) => {
    const handle = (label ?? "").trim().replace(/^@?/, "");
    return handle ? `@${handle}` : " ";
  });
}

export interface TargetContext {
  people: readonly Person[];
  /** `slackUsers` from `GET /api/settings`. */
  slackUsers: Record<string, string>;
  /** The caller's jack; never a target. Empty when it is not known yet. */
  caller: string;
}

export interface SlackTargets {
  /** The text to send to the Exchange: group mentions replaced by their `@handle`. */
  text: string;
  /** Jacks in order of first mention, without duplicates. */
  targets: string[];
}

export function findSlackTargets(rawText: string, ctx: TargetContext): SlackTargets {
  const text = normaliseGroupMentions(rawText);
  const slackUsers = Object.fromEntries(slackUserMap(ctx.people, { slackUsers: ctx.slackUsers }));
  const { targets } = findTargets(text, { people: ctx.people as Person[], settings: { slackUsers }, source: "slack", caller: ctx.caller });
  return { text, targets };
}
