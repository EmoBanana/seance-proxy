// A fake Exchange API for page tests: a small in-memory state behind a `fetch` stand-in, plus a renderer that wraps a page in the real provider.
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { SeanceProvider } from "@/lib/seance-context";
import type { AuditView, CallResult, LineView, ModelView, SecretView, SettingsView, StateView } from "@/lib/types";
import { JACKS } from "./test-fixtures";

export interface Backend {
  state: StateView;
  calls: CallResult[];
  secrets: SecretView[];
  audit: AuditView;
  settings: SettingsView;
  /** Every non-GET request, as "METHOD /path". */
  log: string[];
  /** The last body sent per "METHOD /path". */
  bodies: Record<string, unknown>;
  model: ModelView;
  fetch: typeof fetch;
}

export const TEMPLATES = [
  { id: "budget_left_at_least", topic: "budget", says: "Is there at least {amount} left in the {category} budget this quarter?" },
  { id: "vendor_approved", topic: "vendor", says: "Is {vendor} an approved vendor?" },
  { id: "third", topic: "t", says: "Third template?" },
  { id: "fourth", topic: "t", says: "Fourth template?" },
];

const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export function backend(over: Partial<StateView> = {}, extra: Partial<Pick<Backend, "calls" | "secrets" | "audit" | "settings" | "model">> = {}): Backend {
  const b: Backend = {
    state: { mode: "sandbox", epoch: "epoch-1", viewer: "@ana", now: 0, jacks: JACKS, owns: [], lines: [], pendingCalls: [], requests: [], approvals: [], status: { model: { provider: "rules" }, slack: { online: false }, familiar: {} }, ...over },
    calls: [],
    secrets: [],
    audit: { verified: true, total: 0, tickets: [] },
    settings: { mode: "sandbox", editable: false, accessRequestUrl: null, accessRequestSource: null, sealed: { everyone: [], byJack: {}, editable: false }, vaults: [], slackUsers: {} },
    log: [],
    bodies: {},
    model: { provider: "rules", model: "rules", status: "rules" },
    fetch: undefined as never,
    ...extra,
  };
  const setStatus = (id: string, status: LineView["status"]) => {
    b.state.lines = b.state.lines.map((l) => (l.id === id ? { ...l, status } : l));
    b.state.requests = b.state.requests.map((l) => (l.id === id ? { ...l, status } : l)).filter((l) => l.status === "REQUESTED");
  };
  b.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = url.split("?")[0]!;
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      b.log.push(`${method} ${path}`);
      b.bodies[`${method} ${path}`] = init?.body ? JSON.parse(String(init.body)) : undefined;
    }
    if (method === "GET") {
      const q = /^\/api\/agents\/([^/]+)\/questions$/.exec(path);
      if (q) return json({ jack: decodeURIComponent(q[1]!), questions: TEMPLATES });
      if (path === "/api/state") return json(b.state);
      if (path === "/api/model") return json(b.model);
      if (path === "/api/calls") return json({ now: 0, results: b.calls });
      if (path === "/api/secrets") return json({ secrets: b.secrets });
      if (path === "/api/audit") return json(b.audit);
      if (path === "/api/settings") return json(b.settings);
      return json({ error: "NOT_FOUND" }, 404);
    }
    const m = /^\/api\/lines\/([^/]+)\/(approve|decline|release)$/.exec(path);
    if (m) {
      setStatus(decodeURIComponent(m[1]!), m[2] === "approve" || m[2] === "release" ? "OPEN" : "CLOSED");
      return json({ line: b.state.lines.find((l) => l.id === decodeURIComponent(m[1]!)) });
    }
    const d = /^\/api\/lines\/([^/]+)$/.exec(path);
    if (d && method === "DELETE") {
      setStatus(decodeURIComponent(d[1]!), "CLOSED");
      return json({});
    }
    if (path === "/api/lines" || path === "/api/lines/request") {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const l = { id: `line-new-${b.state.lines.length}`, from: body.from ?? b.state.viewer, to: body.to, topics: body.topics, allowedAnswers: body.allowedAnswers, budgetMillibits: body.budgetBits * 1000, windowStart: 0, windowDays: 7, spentMillibits: 0, askFirst: !!body.askFirst, status: path === "/api/lines" ? "OPEN" : "REQUESTED", bitsLeftMillibits: body.budgetBits * 1000, bitsLeft: `${body.budgetBits}.00`, budgetBits: `${body.budgetBits}.00` } as LineView;
      b.state.lines = [...b.state.lines, l];
      if (l.status === "REQUESTED") b.state.requests = [...b.state.requests, l];
      return json({ line: l });
    }
    const a = /^\/api\/calls\/([^/]+)\/approval$/.exec(path);
    if (a) {
      b.state.approvals = b.state.approvals.filter((x) => x.callId !== decodeURIComponent(a[1]!));
      return json({ result: {} });
    }
    return json({ ok: true });
  }) as typeof fetch;
  return b;
}

/** Renders a page inside the real provider, talking to the fake backend. */
export const renderApp = (ui: ReactElement, b: Backend) => render(<SeanceProvider fetchImpl={b.fetch}>{ui}</SeanceProvider>);
