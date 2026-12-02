import fs from "node:fs";
import path from "node:path";
import type { Block, CallResult, LogEvent, Person, SlackLike } from "../types";

export const T0 = Date.UTC(2026, 11, 2, 9, 0, 0);

export const SLACK_IDS = { "@ana": "U0ANA", "@ben": "U0BEN", "@wenn": "U0WENN" } as const;

/** The sample people from data/people.json (read only) with a Slack ID for each person. */
export function samplePeople(): Person[] {
  const file = path.join(process.cwd(), "data", "people.json");
  const people = JSON.parse(fs.readFileSync(file, "utf8")) as Person[];
  return people.map((p) => (p.kind === "person" ? { ...p, slackUserId: SLACK_IDS[p.jack as keyof typeof SLACK_IDS] ?? p.slackUserId ?? "" } : p));
}

export interface SentMessage {
  channel: string;
  thread_ts: string;
  text: string;
  blocks?: Block[];
  ts: string;
}
export interface EditedMessage {
  channel: string;
  ts: string;
  text: string;
  blocks?: Block[];
}

export class FakeSlack implements SlackLike {
  readonly posts: SentMessage[] = [];
  readonly updates: EditedMessage[] = [];
  readonly ephemerals: Array<{ channel: string; user: string; thread_ts?: string; text: string }> = [];
  private n = 0;

  async postMessage(a: { channel: string; thread_ts: string; text: string; blocks?: Block[] }): Promise<{ ts: string }> {
    const ts = `1700000000.${String(++this.n).padStart(6, "0")}`;
    this.posts.push({ ...a, ts });
    return { ts };
  }
  async update(a: EditedMessage): Promise<void> {
    this.updates.push(a);
  }
  async postEphemeral(a: { channel: string; user: string; thread_ts?: string; text: string }): Promise<void> {
    this.ephemerals.push(a);
  }
}

export interface FakeRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body?: unknown;
}
export type FakeReply = { status: number; body?: unknown } | Error;

/** A scripted `fetch`: records every request; `reply` decides the response (or throws, like a network error). */
export function fakeFetch(reply: (req: FakeRequest) => FakeReply | Promise<FakeReply>): { fetch: typeof fetch; requests: FakeRequest[] } {
  const requests: FakeRequest[] = [];
  const f = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const req: FakeRequest = {
      method: init?.method ?? "GET",
      path: url.pathname + url.search,
      headers,
      ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) as unknown } : {}),
    };
    requests.push(req);
    const r = await reply(req);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status, headers: { "content-type": "application/json" } });
  };
  return { fetch: f as typeof fetch, requests };
}

export function fakeClock(start = T0) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    /** A `sleep` that moves the fake clock instead of waiting. */
    sleep: async (ms: number) => {
      t += ms;
    },
  };
}

export function logSink() {
  const events: LogEvent[] = [];
  return { events, log: (e: LogEvent) => void events.push(e) };
}

/** A CallResult as the Exchange returns it, for one decision. */
export function callResult(over: Partial<CallResult> & Pick<CallResult, "decision">): CallResult {
  const base: CallResult = {
    id: "call-1",
    ref: "slack:Ev1:@secops",
    source: "slack",
    from: "@ana",
    to: "@secops",
    text: "@secops is our EU region compliant?",
    decision: "DELIVERED",
    status: "REFUSED",
    chargedMillibits: 0,
    bits: "0.00",
    createdAt: T0,
    updatedAt: T0,
  };
  return { ...base, ...over };
}

export const delivered = (over: Partial<CallResult> = {}): CallResult =>
  callResult({ decision: "DELIVERED", status: "ANSWERED", value: "COMPLIANT", chargedMillibits: 1585, bits: "1.58", bitsLeft: "10.41", lineId: "line-ana-secops", agent: "rules", ...over });

export const lineView = (over: Record<string, unknown> = {}) => ({
  id: "line-ana-secops",
  from: "@ana",
  to: "@secops",
  status: "OPEN",
  budgetBits: "12.00",
  bitsLeft: "10.41",
  windowStart: T0,
  ...over,
});
