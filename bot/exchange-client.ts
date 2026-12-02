import { z } from "zod";
import type { CallResult } from "./types";

/** The app is unreachable, answered with a server error, or answered something the bot cannot read. `code` is safe to log. */
export class SwitchboardDown extends Error {
  constructor(readonly code: string) {
    super(`The switchboard is down (${code}).`);
    this.name = "SwitchboardDown";
  }
}
export class UnknownCaller extends Error {
  constructor() {
    super("UNKNOWN_CALLER");
    this.name = "UnknownCaller";
  }
}
export class NoTarget extends Error {
  constructor() {
    super("NO_TARGET");
    this.name = "NoTarget";
  }
}

// Only the fields the bot reads. Anything else the Exchange sends is dropped here, so it cannot reach a Slack message.
const resultSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  decision: z.string(),
  status: z.enum(["ANSWERED", "REFUSED", "PENDING"]),
  value: z.string().optional(),
  reply: z.string().optional(),
  bits: z.string().optional(),
  bitsLeft: z.string().optional(),
  lineId: z.string().optional(),
  agent: z.string().optional(),
  routes: z.object({ requestLine: z.string(), accessRequest: z.string().optional(), hint: z.string().optional() }).optional(),
  answerable: z.array(z.string()).optional(),
  reasons: z.array(z.string()).optional(),
});
const callsBody = z.object({ results: z.array(resultSchema), pending: z.boolean().optional() });
const callBody = z.object({ result: resultSchema });
const settingsBody = z.object({ slackUsers: z.record(z.string(), z.string()).default({}) });
const linesBody = z.object({
  lines: z.array(z.object({ id: z.string(), budgetBits: z.string().optional(), bitsLeft: z.string().optional(), windowStart: z.number().optional() })),
});
const errorBody = z.object({ error: z.string() });

export interface LineInfo {
  id: string;
  budgetBits?: string;
  bitsLeft?: string;
  windowStart?: number;
}

export interface PlaceCallInput {
  callerJack: string;
  text: string;
  sourceRef: string;
}

export interface ExchangeClient {
  placeCall(input: PlaceCallInput): Promise<{ results: CallResult[]; pending: boolean }>;
  getCall(id: string): Promise<CallResult>;
  getSettings(): Promise<{ slackUsers: Record<string, string> }>;
  getLines(): Promise<LineInfo[]>;
  heartbeat(): Promise<void>;
}

const asResult = (r: z.infer<typeof resultSchema>): CallResult => r as unknown as CallResult;

export function createExchangeClient(opts: { url: string; fetch?: typeof fetch; timeoutMs?: number }): ExchangeClient {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.url.replace(/\/+$/, "");
  const timeoutMs = opts.timeoutMs ?? 40_000;

  async function request<T>(method: "GET" | "POST", path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers: { "x-seance-viewer": "admin", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new SwitchboardDown("NETWORK");
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      json = undefined;
    }
    if (!res.ok) {
      const code = errorBody.safeParse(json);
      if (res.status === 400 && code.success && code.data.error === "UNKNOWN_CALLER") throw new UnknownCaller();
      if (res.status === 400 && code.success && code.data.error === "NO_TARGET") throw new NoTarget();
      throw new SwitchboardDown(code.success ? code.data.error : `HTTP_${res.status}`);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new SwitchboardDown("BAD_RESPONSE");
    return parsed.data;
  }

  return {
    async placeCall(input) {
      const r = await request("POST", "/api/calls", callsBody, { callerJack: input.callerJack, text: input.text, source: "slack", sourceRef: input.sourceRef, wait: true });
      return { results: r.results.map(asResult), pending: r.pending === true };
    },
    async getCall(id) {
      return asResult((await request("GET", `/api/calls/${encodeURIComponent(id)}`, callBody)).result);
    },
    getSettings: () => request("GET", "/api/settings", settingsBody),
    async getLines() {
      return (await request("GET", "/api/lines", linesBody)).lines;
    },
    async heartbeat() {
      await request("POST", "/api/integrations/slack/heartbeat", z.unknown());
    },
  };
}
