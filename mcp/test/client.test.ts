import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import { EXAMPLE, FUNCTIONS, TYPES, declarations } from "../src/api.js";
import { SeanceError, createSeanceClient } from "../src/client.js";
import { DEFAULT_URL, loadConfig, type Mode } from "../src/config.js";
import { CookieJar } from "../src/cookies.js";
import { createSeanceServer } from "../src/tools.js";

const URL_ = "https://exchange.example.com";

/** A whole call result, as the exchange returns it, with every field the client must not pass on. */
const fullResult = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  ref: "mcp:x:@secops",
  source: "mcp",
  from: "@ana",
  to: "@secops",
  text: "@secops is our EU environment compliant?",
  topic: "compliance",
  decision: "DELIVERED",
  status: "ANSWERED",
  value: "COMPLIANT",
  reply: "COMPLIANT · 1.58 bits",
  chargedMillibits: 1585,
  bits: "1.58",
  bitsLeft: "10.41",
  lineId: "line-ana-secops",
  agent: "rules",
  parser: "rules",
  juror: { verdict: "OK", reason: "fine", by: "rules" },
  note: "internal note",
  evidence: [{ file: "regions.md", locator: "EU", sha256: "ab".repeat(32) }],
  createdAt: 1,
  updatedAt: 2,
  ...over,
});

type Route = (req: { method: string; path: string; body: unknown; headers: Record<string, string> }) => { status?: number; body?: unknown; setCookie?: string[] } | undefined;

function mockExchange(route: Route) {
  const seen: Array<{ method: string; path: string; body: unknown; headers: Record<string, string>; redirect?: string }> = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const req = { method: init?.method ?? "GET", path: url.pathname + url.search, body, headers };
    seen.push({ ...req, ...(init?.redirect ? { redirect: init.redirect } : {}) });
    const r = route(req) ?? { status: 404, body: { error: "NOT_FOUND" } };
    const h = new Headers({ "content-type": "application/json" });
    for (const c of r.setCookie ?? []) h.append("set-cookie", c);
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status ?? 200, headers: h });
  });
  return { fetch: fetchMock as unknown as typeof fetch, seen };
}

const LINES = [
  { id: "l1", from: "@ana", to: "@secops", status: "OPEN", allowedAnswers: ["COMPLIANT", "NOT_COMPLIANT", "NEEDS_REVIEW"], bitsLeft: "12.00", topics: ["compliance"], reason: "x" },
  { id: "l2", from: "@ana", to: "@devops", status: "OPEN", allowedAnswers: ["QUOTE_RM3K", "QUOTE_RM12K"], bitsLeft: "24.00", topics: ["pricing"] },
  { id: "l3", from: "@ben", to: "@finops", status: "OPEN", allowedAnswers: ["YES", "NO"], bitsLeft: "10.00", topics: ["budget"] },
  { id: "l4", from: "@ana", to: "@wenn", status: "OPEN", allowedAnswers: ["ON_TRACK", "AT_RISK", "LATE"], topics: ["release_status"] },
];

/** A small exchange: lines, questions, calls, line requests. */
const exchange: Route = ({ method, path, body }) => {
  if (method === "GET" && path === "/api/lines") return { body: { lines: LINES } };
  if (method === "GET" && path === "/api/agents/%40devops/questions") return { body: { jack: "@devops", questions: [{ id: "q", topic: "pricing", says: "quote for <users> users in <region> at <sla>", secret: "never" }] } };
  if (method === "GET" && path === "/api/agents/%40secops/questions") return { body: { jack: "@secops", questions: [] } };
  if (method === "GET" && path === "/api/agents/%40finops/questions") return { body: { jack: "@finops", questions: [{ id: "a", topic: "budget", says: "is <category> above <amount>?" }, { id: "b", topic: "budget", says: "x" }, { id: "c", topic: "vendor", says: "y" }] } };
  if (method === "POST" && path === "/api/calls") {
    const to = String((body as { text: string }).text).split(" ")[0];
    if (to === "@secops") return { body: { results: [fullResult()] } };
    if (to === "@devops") return { body: { results: [fullResult({ to: "@devops", value: "QUOTE_RM12K", bitsLeft: "21.67" })] } };
    if (to === "@nobody") return { status: 400, body: { error: "NO_TARGET", message: "Tag someone, for example @finops.", knownTargets: ["@finops"] } };
  }
  if (method === "POST" && path === "/api/lines/request") return { status: 201, body: { line: { id: "l9", status: "REQUESTED", from: "@ana", to: (body as { to: string }).to, reason: "secret reason" } } };
  return undefined;
};

describe("ring", () => {
  it("returns only stamp, answer and bitsLeft from a delivered call", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    const r = await client.ring("@secops", "is our EU environment compliant?");
    expect(r).toEqual({ stamp: "DELIVERED", answer: "COMPLIANT", bitsLeft: "10.41" });
    expect(Object.keys(r).sort()).toEqual(["answer", "bitsLeft", "stamp"]);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.method).toBe("POST");
    expect(seen[0]!.path).toBe("/api/calls");
    expect(seen[0]!.body).toMatchObject({ callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "mcp", wait: true });
    expect((seen[0]!.body as { sourceRef: string }).sourceRef).toMatch(/^mcp:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(seen[0]!.redirect).toBe("error");
  });

  it("every ring is a new call (a new sourceRef)", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    await client.ring("@secops", "q");
    await client.ring("@secops", "q");
    const refs = seen.map((s) => (s.body as { sourceRef: string }).sourceRef);
    expect(new Set(refs).size).toBe(2);
  });

  it("adds a route on refusals that offer one, and nothing else", async () => {
    const results: Record<string, unknown> = {
      access: fullResult({ decision: "NO_LINE", status: "REFUSED", value: undefined, bitsLeft: undefined, routes: { requestLine: "/lines?request=%40finops", accessRequest: "https://access.example.com/new?owner=%40finops&question=q" } }),
      page: fullResult({ decision: "REFUSED_FLOOR", status: "REFUSED", value: undefined, routes: { requestLine: "/lines?request=%40finops", hint: "Ask FinOps to open a line." } }),
      sealed: fullResult({ decision: "SEALED", status: "REFUSED", value: "Can neither confirm nor deny.", bitsLeft: undefined }),
      pending: fullResult({ decision: "CONNECT", status: "PENDING", value: undefined }),
      approval: fullResult({ decision: "PENDING_APPROVAL", status: "PENDING", value: undefined }),
      repeat: fullResult({ decision: "REPEAT", value: "COMPLIANT" }),
      rejected: fullResult({ decision: "REJECTED_VALUE", value: "RM37400" }),
    };
    let key = "";
    const { fetch } = mockExchange(({ path }) => (path === "/api/calls" ? { body: { results: [results[key]] } } : undefined));
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    const ring = async (k: string) => {
      key = k;
      return client.ring("@secops", "q");
    };
    expect(await ring("access")).toEqual({ stamp: "NO_LINE", answer: null, bitsLeft: null, route: "https://access.example.com/new?owner=%40finops&question=q" });
    expect(await ring("page")).toEqual({ stamp: "REFUSED_FLOOR", answer: null, bitsLeft: "10.41", route: `${URL_}/lines?request=%40finops` });
    expect(await ring("sealed")).toEqual({ stamp: "SEALED", answer: null, bitsLeft: null });
    expect(await ring("pending")).toEqual({ stamp: "PENDING", answer: null, bitsLeft: "10.41" });
    expect(await ring("approval")).toEqual({ stamp: "PENDING_APPROVAL", answer: null, bitsLeft: "10.41" });
    expect(await ring("repeat")).toEqual({ stamp: "REPEAT", answer: "COMPLIANT", bitsLeft: "10.41" });
    // A value that is not an allowed answer never comes through as one.
    expect(await ring("rejected")).toEqual({ stamp: "REJECTED_VALUE", answer: null, bitsLeft: "10.41" });
  });

  it("refuses a question that tags someone else, and a bad jack, without calling the exchange", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    await expect(client.ring("@secops", "and @finops, is the budget above RM50k?")).rejects.toThrow("the question cannot tag anyone");
    await expect(client.ring("@secops", "<@U123> hi")).rejects.toThrow(SeanceError);
    await expect(client.ring("secops", "hi")).rejects.toThrow("to must be a jack");
    await expect(client.ring("@secops", "   ")).rejects.toThrow("question must be a non-empty string");
    await expect(client.ring("@secops", "x".repeat(1901))).rejects.toThrow("at most 1900");
    // An email address is not a tag.
    await client.ring("@secops", "mail ana@example.com the answer");
    expect(seen).toHaveLength(1);
  });

  it("turns exchange errors and network failures into short messages", async () => {
    const { fetch } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    await expect(client.ring("@nobody", "q")).rejects.toThrow("NO_TARGET: Tag someone, for example @finops.");
    const down = createSeanceClient({
      url: URL_,
      caller: "@ana",
      fetch: (async () => {
        throw Object.assign(new TypeError("fetch failed"), { cause: new Error("connect ECONNREFUSED 10.0.0.1:443") });
      }) as unknown as typeof fetch,
    });
    const err = await down.ring("@secops", "q").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SeanceError);
    expect((err as Error).message).toBe("Could not reach the exchange.");
    expect(String((err as Error).cause ?? "")).toBe("");
  });
});

describe("cookie jar and caller header", () => {
  it("keeps the seance_room cookie for the life of the client and sends it back", async () => {
    let n = 0;
    const { fetch, seen } = mockExchange((req) => {
      n++;
      const r = exchange(req);
      return n === 1 ? { ...r, setCookie: ["seance_room=room-7f3a; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400"] } : r;
    });
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    await client.ring("@secops", "q1");
    await client.ring("@devops", "q2");
    await client.whoCanIRing();
    expect(seen[0]!.headers.cookie).toBeUndefined();
    for (const s of seen.slice(1)) expect(s.headers.cookie).toBe("seance_room=room-7f3a");
  });

  it("drops a cookie the exchange expires, and ignores malformed ones", () => {
    let now = 1_000_000;
    const jar = new CookieJar(() => now);
    jar.store(["seance_room=a1; Path=/", "bad name=x", "=novalue", "other=b2; Max-Age=10"]);
    expect(jar.header()).toBe("seance_room=a1; other=b2");
    now += 11_000;
    expect(jar.header()).toBe("seance_room=a1");
    jar.store(["seance_room=gone; Max-Age=0"]);
    expect(jar.get("seance_room")).toBeUndefined();
    jar.store([`seance_room=z9; Expires=${new Date(now + 60_000).toUTCString()}`]);
    expect(jar.get("seance_room")).toBe("z9");
  });

  it("sends x-seance-viewer: SEANCE_CALLER on every request", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ben", fetch });
    await client.whoCanIRing();
    await client.ring("@secops", "q");
    await client.requestLine("@finops", "Need a yes/no on the tools budget.");
    expect(seen.length).toBeGreaterThan(3);
    for (const s of seen) expect(s.headers["x-seance-viewer"]).toBe("@ben");
  });

  it("refuses a caller that is not a jack", () => {
    expect(() => createSeanceClient({ url: URL_, caller: "ana; drop", fetch: mockExchange(exchange).fetch })).toThrow(SeanceError);
  });
});

describe("whoCanIRing and requestLine", () => {
  it("lists only the caller's lines, with replies, bits left and question templates (no ids or extra fields)", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    expect(await client.whoCanIRing()).toEqual([
      { agent: "@secops", status: "OPEN", replies: ["COMPLIANT", "NOT_COMPLIANT", "NEEDS_REVIEW"], bitsLeft: "12.00", questions: [] },
      { agent: "@devops", status: "OPEN", replies: ["QUOTE_RM3K", "QUOTE_RM12K"], bitsLeft: "24.00", questions: [{ topic: "pricing", says: "quote for <users> users in <region> at <sla>" }] },
      { agent: "@wenn", status: "OPEN", replies: ["ON_TRACK", "AT_RISK", "LATE"], bitsLeft: null, questions: [] },
    ]);
    expect(seen.map((s) => s.path)).toEqual(["/api/lines", "/api/agents/%40secops/questions", "/api/agents/%40devops/questions", "/api/agents/%40wenn/questions"]);
  });

  it("requests a yes/no line with the agent's topics and returns only its status", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = createSeanceClient({ url: URL_, caller: "@ana", fetch });
    expect(await client.requestLine("@finops", "Client X asked about a tools upgrade.")).toEqual({ status: "REQUESTED" });
    expect(seen.at(-1)!.body).toEqual({ to: "@finops", topics: ["budget", "vendor"], allowedAnswers: ["YES", "NO"], budgetBits: 4, reason: "Client X asked about a tools upgrade." });
    const exists = createSeanceClient({ url: URL_, caller: "@ana", fetch: mockExchange(({ path }) => (path === "/api/lines/request" ? { status: 409, body: { error: "LINE_EXISTS" } } : undefined)).fetch });
    expect(await exists.requestLine("@secops", "why")).toEqual({ status: "LINE_EXISTS" });
    await expect(client.requestLine("@finops", "x".repeat(201))).rejects.toThrow("at most 200");
  });
});

describe("config", () => {
  it("defaults to the hosted exchange, @ana and Code Mode", () => {
    expect(loadConfig({})).toEqual({ url: DEFAULT_URL, caller: "@ana", mode: "code" });
    expect(loadConfig({ SEANCE_URL: "http://localhost:3000/", SEANCE_CALLER: "@ben", SEANCE_MCP_MODE: "tools" })).toEqual({ url: "http://localhost:3000", caller: "@ben", mode: "tools" });
  });
  it("refuses bad values with a plain message", () => {
    expect(() => loadConfig({ SEANCE_URL: "file:///etc/passwd" })).toThrow("SEANCE_URL");
    expect(() => loadConfig({ SEANCE_URL: "https://user:pw@example.com" })).toThrow("SEANCE_URL");
    expect(() => loadConfig({ SEANCE_CALLER: "ana" })).toThrow("SEANCE_CALLER");
    expect(() => loadConfig({ SEANCE_MCP_MODE: "shell" })).toThrow("SEANCE_MCP_MODE");
  });
});

async function connect(mode: Mode, fetch: typeof globalThis.fetch) {
  const server = createSeanceServer({ mode, client: createSeanceClient({ url: URL_, caller: "@ana", fetch }) });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}
const textOf = (r: unknown) => JSON.parse(((r as { content: Array<{ text: string }> }).content[0]!).text);

describe("MCP server", () => {
  it("Code Mode lists exactly one tool, seance_code, with the generated declarations and the example", async () => {
    const client = await connect("code", mockExchange(exchange).fetch);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["seance_code"]);
    const tool = tools[0]!;
    expect(Object.keys((tool.inputSchema as { properties: object }).properties)).toEqual(["code"]);
    expect(tool.description).toContain(declarations());
    expect(tool.description).toContain(EXAMPLE);
    expect(tool.description).toContain("declare const seance: {");
    expect(tool.description).toContain("ring(to: string, question: string): Promise<Ring>;");
    for (const f of FUNCTIONS) expect(tool.description).toContain(`${f.name}(`);
    for (const t of TYPES) for (const f of t.fields) expect(tool.description).toContain(`  ${f.name}${f.optional ? "?" : ""}: ${f.type};`);
    expect(tool.description).toMatch(/\/\*\*/);
  });

  it("tools mode lists who_can_i_ring, ring and request_line with their inputs", async () => {
    const client = await connect("tools", mockExchange(exchange).fetch);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["request_line", "ring", "who_can_i_ring"]);
    const props = (name: string) => Object.keys((tools.find((t) => t.name === name)!.inputSchema as { properties?: object }).properties ?? {});
    expect(props("ring")).toEqual(["to", "question"]);
    expect(props("request_line")).toEqual(["to", "reason"]);
    expect(props("who_can_i_ring")).toEqual([]);
    for (const t of tools) expect((t.description ?? "").length).toBeGreaterThan(40);
  });

  it("seance_code runs the example against the exchange and returns only the verdict", async () => {
    const { fetch, seen } = mockExchange(exchange);
    const client = await connect("code", fetch);
    const r = await client.callTool({ name: "seance_code", arguments: { code: EXAMPLE } });
    expect(r.isError).toBeFalsy();
    expect(textOf(r)).toEqual({ result: { verdict: "GO", quote: "QUOTE_RM12K" }, logs: [] });
    expect(seen.filter((s) => s.path === "/api/calls").map((s) => (s.body as { source: string }).source)).toEqual(["mcp", "mcp"]);
  });

  it("seance_code reports an error as { error } with isError", async () => {
    const client = await connect("code", mockExchange(exchange).fetch);
    const r = await client.callTool({ name: "seance_code", arguments: { code: `async () => { throw new Error("nope"); }` } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toEqual({ error: "nope" });
  });

  it("tools mode rings and reports refusals the same way", async () => {
    const client = await connect("tools", mockExchange(exchange).fetch);
    expect(textOf(await client.callTool({ name: "ring", arguments: { to: "@devops", question: "what should we quote?" } }))).toEqual({ stamp: "DELIVERED", answer: "QUOTE_RM12K", bitsLeft: "21.67" });
    const bad = await client.callTool({ name: "ring", arguments: { to: "@nobody", question: "q" } });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toEqual({ error: "NO_TARGET: Tag someone, for example @finops." });
    expect(textOf(await client.callTool({ name: "who_can_i_ring", arguments: {} }))).toHaveLength(3);
    expect(textOf(await client.callTool({ name: "request_line", arguments: { to: "@finops", reason: "why" } }))).toEqual({ status: "REQUESTED" });
  });
});
