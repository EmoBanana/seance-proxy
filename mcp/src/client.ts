import { randomUUID } from "node:crypto";
import { z } from "zod";
import { JACK } from "./config.js";
import { CookieJar } from "./cookies.js";

/** One line the caller holds, and what the agent on the other end can answer. */
export interface AgentLine {
  agent: string;
  status: string;
  replies: string[];
  bitsLeft: string | null;
  questions: Array<{ topic: string; says: string }>;
}

/** What one ring returns. Nothing else from the call result ever leaves the client. */
export interface RingResult {
  stamp: string;
  answer: string | null;
  bitsLeft: string | null;
  route?: string;
}

export interface LineRequestResult {
  status: string;
}

export interface SeanceClient {
  readonly caller: string;
  whoCanIRing(signal?: AbortSignal): Promise<AgentLine[]>;
  ring(to: string, question: string, signal?: AbortSignal): Promise<RingResult>;
  requestLine(to: string, reason: string, signal?: AbortSignal): Promise<LineRequestResult>;
}

export interface ClientOptions {
  url: string;
  caller: string;
  fetch?: typeof fetch;
  /** Per request. Calls wait up to 25 s on the exchange, so the default is 30 s. */
  timeoutMs?: number;
  newId?: () => string;
}

/** A refusal from the client or the exchange, with a short message and never a stack, cause or body dump. */
export class SeanceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message.length > 300 ? `${message.slice(0, 299)}…` : message);
    this.name = "SeanceError";
  }
}

/** Decisions whose value is an allowed answer that crossed the line. */
const ANSWERED = new Set(["DELIVERED", "REPEAT", "ALREADY_KNOWN", "DUPLICATE"]);
/** "@name" or a Slack "<@U…>" anywhere in the question would ring someone else too. */
const MENTION = /(?<![\w@<])@[A-Za-z]|<@[A-Z0-9]/;
export const MAX_QUESTION = 1900;
export const MAX_REASON = 200;
const MAX_BODY = 2 * 1024 * 1024;

const lineSchema = z.object({ from: z.string(), to: z.string(), status: z.string(), allowedAnswers: z.array(z.string()), bitsLeft: z.string().optional() });
const linesReply = z.object({ lines: z.array(lineSchema) });
const questionsReply = z.object({ questions: z.array(z.object({ topic: z.string(), says: z.string() })) });
const routesSchema = z.object({ requestLine: z.string().optional(), accessRequest: z.string().optional() });
const callSchema = z.object({ to: z.string(), decision: z.string(), status: z.string(), value: z.string().optional(), bitsLeft: z.string().optional(), routes: routesSchema.optional() });
const callsReply = z.object({ results: z.array(callSchema) });
const lineReply = z.object({ line: z.object({ status: z.string() }) });
const errorReply = z.object({ error: z.string(), message: z.string().optional() });

const jack = (field: string, v: unknown): string => {
  if (typeof v !== "string" || !JACK.test(v)) throw new SeanceError("BAD_INPUT", `${field} must be a jack like @secops.`);
  return v;
};
const text = (field: string, v: unknown, max: number): string => {
  if (typeof v !== "string" || !v.trim()) throw new SeanceError("BAD_INPUT", `${field} must be a non-empty string.`);
  const t = v.trim();
  if (t.length > max) throw new SeanceError("BAD_INPUT", `${field} can be at most ${max} characters.`);
  return t;
};

const isHttpUrl = (u: string): boolean => {
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:";
  } catch {
    return false;
  }
};

export function createSeanceClient(opts: ClientOptions): SeanceClient {
  const base = opts.url.replace(/\/+$/, "");
  const doFetch = opts.fetch ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const newId = opts.newId ?? randomUUID;
  const jar = new CookieJar();
  const caller = jack("SEANCE_CALLER", opts.caller);

  async function request(method: "GET" | "POST", path: string, body?: unknown, signal?: AbortSignal): Promise<{ status: number; data: unknown }> {
    const headers: Record<string, string> = { accept: "application/json", "x-seance-viewer": caller };
    if (body !== undefined) headers["content-type"] = "application/json";
    const cookie = jar.header();
    if (cookie) headers.cookie = cookie;
    const timeout = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        // Cookies and the caller header never follow a redirect to another origin.
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      if (signal?.aborted) throw new SeanceError("ABORTED", "The call was cancelled.");
      if (timeout.aborted) throw new SeanceError("TIMEOUT", "The exchange did not answer in time.");
      throw new SeanceError("UNREACHABLE", "Could not reach the exchange.");
    }
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    jar.store(setCookies);
    let raw: string;
    try {
      raw = await res.text();
    } catch {
      throw new SeanceError("UNREACHABLE", "Could not read the exchange's reply.");
    }
    if (raw.length > MAX_BODY) throw new SeanceError("BAD_REPLY", "The exchange's reply was too large.");
    let data: unknown = undefined;
    try {
      data = raw ? JSON.parse(raw) : undefined;
    } catch {
      data = undefined;
    }
    return { status: res.status, data };
  }

  const fail = (status: number, data: unknown): SeanceError => {
    const e = errorReply.safeParse(data);
    if (e.success) return new SeanceError(e.data.error, e.data.message ? `${e.data.error}: ${e.data.message}` : e.data.error);
    return new SeanceError("HTTP_" + status, `The exchange replied ${status}.`);
  };
  const parse = <T>(schema: z.ZodType<T>, data: unknown): T => {
    const r = schema.safeParse(data);
    if (!r.success) throw new SeanceError("BAD_REPLY", "The exchange's reply had an unexpected shape.");
    return r.data;
  };

  async function questionsOf(agent: string, signal?: AbortSignal): Promise<Array<{ topic: string; says: string }>> {
    const r = await request("GET", `/api/agents/${encodeURIComponent(agent)}/questions`, undefined, signal);
    if (r.status === 404) return []; // familiars and people have no question templates
    if (r.status >= 400) throw fail(r.status, r.data);
    return parse(questionsReply, r.data).questions.map((q) => ({ topic: q.topic, says: q.says }));
  }

  return {
    caller,

    async whoCanIRing(signal) {
      const r = await request("GET", "/api/lines", undefined, signal);
      if (r.status >= 400) throw fail(r.status, r.data);
      const mine = parse(linesReply, r.data).lines.filter((l) => l.from === caller);
      const agents = [...new Set(mine.map((l) => l.to))];
      const questions = new Map<string, Array<{ topic: string; says: string }>>();
      for (const a of agents) questions.set(a, await questionsOf(a, signal));
      return mine.map((l) => ({ agent: l.to, status: l.status, replies: [...l.allowedAnswers], bitsLeft: l.bitsLeft ?? null, questions: questions.get(l.to) ?? [] }));
    },

    async ring(toRaw, questionRaw, signal) {
      const to = jack("to", toRaw);
      const question = text("question", questionRaw, MAX_QUESTION);
      if (MENTION.test(question)) throw new SeanceError("BAD_INPUT", "Put the agent in `to`; the question cannot tag anyone.");
      const body = { callerJack: caller, text: `${to} ${question}`, source: "mcp", sourceRef: `mcp:${newId()}`, wait: true };
      const r = await request("POST", "/api/calls", body, signal);
      if (r.status >= 400) throw fail(r.status, r.data);
      const { results } = parse(callsReply, r.data);
      const hit = results.find((x) => x.to.toLowerCase() === to.toLowerCase()) ?? results[0];
      if (!hit) throw new SeanceError("BAD_REPLY", "The exchange returned no call.");
      const stamp = hit.status === "PENDING" && hit.decision === "CONNECT" ? "PENDING" : hit.decision;
      const answer = ANSWERED.has(hit.decision) && hit.value !== undefined ? hit.value : null;
      const out: RingResult = { stamp, answer, bitsLeft: hit.bitsLeft ?? null };
      const route = routeOf(hit.routes);
      if (route) out.route = route;
      return out;
    },

    async requestLine(toRaw, reasonRaw, signal) {
      const to = jack("to", toRaw);
      const reason = text("reason", reasonRaw, MAX_REASON);
      const topics = [...new Set((await questionsOf(to, signal)).map((q) => q.topic))].slice(0, 20);
      const body = { to, topics: topics.length ? topics : ["general"], allowedAnswers: ["YES", "NO"], budgetBits: 4, reason };
      const r = await request("POST", "/api/lines/request", body, signal);
      if (r.status === 403 || r.status === 404 || r.status === 409) {
        const e = errorReply.safeParse(r.data);
        return { status: e.success ? e.data.error : `HTTP_${r.status}` };
      }
      if (r.status >= 400) throw fail(r.status, r.data);
      return { status: parse(lineReply, r.data).line.status };
    },
  };

  /** The access-request link with the question filled in, else the Switchboard page to request a line. */
  function routeOf(routes: z.infer<typeof routesSchema> | undefined): string | undefined {
    if (!routes) return undefined;
    if (routes.accessRequest && isHttpUrl(routes.accessRequest)) return routes.accessRequest;
    if (routes.requestLine && routes.requestLine.startsWith("/") && !routes.requestLine.startsWith("//")) return `${base}${routes.requestLine}`;
    return undefined;
  }
}
