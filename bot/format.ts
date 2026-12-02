import { SEALED_REPLY } from "../core/sealed";
import type { Block, CallResult, Reply } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_MS = 7 * DAY_MS;

/** Slack reserves `&`, `<` and `>` in message text. Every dynamic value goes through this. */
export function escapeSlack(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The weekday in the local time zone of the machine running the bot. No zone is passed, so the runtime default applies. */
export const localWeekday = (ms: number): string => new Date(ms).toLocaleDateString("en-US", { weekday: "long" });

export interface FormatContext {
  /** Display name for a jack ("FinOps"); the jack itself when unknown. */
  nameOf(jack: string): string;
  /** App base URL, for the request-a-line link. */
  exchangeUrl: string;
  /** From `GET /api/lines`, for the budget and the weekday. */
  line?: { budgetBits?: string; windowStart?: number } | undefined;
  /** Weekday formatter; defaults to the machine's local time zone. Tests pass a fixed one. */
  weekday?: (ms: number) => string;
}

const section = (text: string): Block => ({ type: "section", text: { type: "mrkdwn", text } });
const plain = (s: string): string => s.replace(/\*/g, "");
const isHttp = (u: string | undefined): u is string => !!u && /^https?:\/\//i.test(u);

function reply(text: string, buttons: Array<{ label: string; url: string }> = []): Reply {
  const blocks: Block[] = [section(text)];
  if (buttons.length) blocks.push({ type: "actions", elements: buttons.map((b) => ({ type: "button", text: { type: "plain_text", text: b.label }, url: b.url })) });
  return { text: plain(text), blocks };
}

function buttonsFor(r: CallResult, ctx: FormatContext, withLine: boolean): Array<{ label: string; url: string }> {
  const out: Array<{ label: string; url: string }> = [];
  if (withLine && r.routes?.requestLine) out.push({ label: "Request a line", url: `${ctx.exchangeUrl.replace(/\/+$/, "")}${r.routes.requestLine}` });
  if (isHttp(r.routes?.accessRequest)) out.push({ label: "Request access", url: r.routes.accessRequest });
  return out;
}

/** The budget as shown: "12.00" reads as "12". */
const budgetText = (b: string): string => b.replace(/\.00$/, "");

export function formatSealed(): Reply {
  return reply(`🤐 ${SEALED_REPLY}`);
}

/** One reply per result. SEALED reads no field of the result except the decision. */
export function formatResult(r: CallResult, ctx: FormatContext): Reply {
  if (r.decision === "SEALED") return formatSealed();

  const to = escapeSlack(ctx.nameOf(r.to));
  const from = escapeSlack(ctx.nameOf(r.from));
  const jack = escapeSlack(r.to);
  const own = (r.reply ?? "").trim();
  const ownText = escapeSlack(own || `${ctx.nameOf(r.to)} did not answer.`);

  switch (r.decision) {
    case "DELIVERED": {
      if (r.value === undefined) return reply(ownText);
      const parts = [`👻 *${jack}* answered *${escapeSlack(r.value)}*`];
      if (r.agent === "code") parts.push("computed in code");
      parts.push(`${escapeSlack(r.bits ?? "0.00")} bits`);
      if (r.bitsLeft !== undefined) {
        const budget = ctx.line?.budgetBits;
        parts.push(budget ? `${escapeSlack(r.bitsLeft)} of ${escapeSlack(budgetText(budget))} bits left this week` : `${escapeSlack(r.bitsLeft)} bits left this week`);
      }
      return reply(parts.join(" · "));
    }
    case "REPEAT":
    case "ALREADY_KNOWN":
      if (r.value === undefined) return reply(ownText);
      return reply(`👻 *${jack}* answered *${escapeSlack(r.value)}* · no new information, 0 bits`);
    case "NO_LINE":
      return reply(`No line from ${from} to ${to}.`, buttonsFor(r, ctx, true));
    case "LINE_PENDING":
      return reply(`⏳ ${from}'s line to ${to} is waiting for ${to} to approve it.`);
    case "NOT_ANSWERABLE": {
      const says = (r.answerable ?? []).map((q) => `“${escapeSlack(q)}”`);
      return reply(says.length ? `❔ ${to} can answer: ${says.join(" · ")}` : ownText, buttonsFor(r, ctx, false));
    }
    case "REFUSED_FLOOR":
      return reply(`🕯 Can't answer: any answer would pin this figure tighter than ${to} allows.`, buttonsFor(r, ctx, false));
    case "TOPIC_BLOCKED":
      return reply("That line doesn't cover this topic.");
    case "DEAD_LINE": {
      const until = ctx.line?.windowStart !== undefined ? (ctx.weekday ?? localWeekday)(ctx.line.windowStart + WINDOW_MS) : "next week";
      return reply(`That line is dead until ${escapeSlack(until)}: out of bits for this week.`);
    }
    case "POSSESSED": {
      const floor = r.reasons?.includes("FLOOR") ? ` Any answer would also have pinned the figure tighter than ${to} allows.` : "";
      return reply(`⛓ This line is possessed: too many narrowing questions. It's been moved to quarantine.${floor}`);
    }
    default:
      return reply(ownText);
  }
}

export const formatPending = (name: string): Reply => reply(`🕯 Summoning ${escapeSlack(name)}'s familiar… waiting for ${escapeSlack(name)} to approve`);
export const formatNotAnswering = (name: string): Reply => reply(`${escapeSlack(name)}'s familiar isn't answering`);
export const formatDown = (): Reply => reply("The switchboard is down. Try again in a minute.");
export const NO_JACK_TEXT = "You don't have a jack yet. Ask an admin to add you in Séance settings.";
