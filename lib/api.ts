import type { AuditView, CallResult, LineView, ModelView, SecretView, SettingsView, StateView } from "./types";

export interface QuestionTemplate {
  id: string;
  topic: string;
  says: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

export interface ApiDeps {
  fetch?: typeof fetch;
  /** The viewer to send, or undefined to let the server pick its default. */
  getViewer: () => string | undefined;
}

interface RequestOptions {
  body?: unknown;
  viewer?: string | null;
  token?: string;
  signal?: AbortSignal;
}

export interface NewLineBody {
  from?: string;
  to: string;
  topics: string[];
  allowedAnswers: string[];
  budgetBits: number;
  askFirst: boolean;
  reason?: string;
}

export interface PlaceCall {
  callerJack: string;
  text: string;
  sourceRef: string;
}

export type Api = ReturnType<typeof createApi>;

export function createApi(deps: ApiDeps) {
  const doFetch = (...a: Parameters<typeof fetch>) => (deps.fetch ?? globalThis.fetch)(...a);

  async function request<T>(method: string, path: string, o: RequestOptions = {}): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {};
    const viewer = o.viewer === undefined ? deps.getViewer() : (o.viewer ?? undefined);
    if (viewer) headers["x-seance-viewer"] = viewer;
    if (o.token) headers.authorization = `Bearer ${o.token}`;
    if (o.body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await doFetch(path, { method, headers, cache: "no-store", ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}), ...(o.signal ? { signal: o.signal } : {}) });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new ApiError(0, "NETWORK", "The switchboard is unreachable.");
    }
    let data: unknown = undefined;
    try {
      data = await res.json();
    } catch {
      // no body
    }
    if (!res.ok && res.status !== 202) {
      const b = (data ?? {}) as { error?: string; message?: string };
      throw new ApiError(res.status, b.error ?? "ERROR", b.message ?? b.error ?? `Request failed (${res.status})`, data);
    }
    return { status: res.status, data: data as T };
  }
  const get = async <T>(path: string, signal?: AbortSignal) => (await request<T>("GET", path, { ...(signal ? { signal } : {}) })).data;
  const send = async <T>(method: string, path: string, o: RequestOptions = {}) => (await request<T>(method, path, o)).data;
  const enc = encodeURIComponent;

  return {
    state: (signal?: AbortSignal) => get<StateView>("/api/state", signal),
    model: (signal?: AbortSignal) => get<ModelView>("/api/model", signal),
    /** The question templates an agent can answer (`says` texts only). */
    questions: (jack: string, signal?: AbortSignal) => get<{ jack: string; questions: QuestionTemplate[] }>(`/api/agents/${enc(jack)}/questions`, signal),
    calls: (since: number, signal?: AbortSignal) => get<{ now: number; results: CallResult[] }>(`/api/calls?since=${since}`, signal),
    /** Posts as `as` (the "Post as" jack): the server only lets a viewer place calls as themself. */
    placeCall: (input: PlaceCall, signal?: AbortSignal) =>
      request<{ results: CallResult[]; pending?: boolean }>("POST", "/api/calls", { viewer: input.callerJack, body: { ...input, source: "web", wait: true }, ...(signal ? { signal } : {}) }).then((r) => r.data),
    /** One call as `viewer` (the caller can always see their own call). */
    callAs: (id: string, viewer: string, signal?: AbortSignal) => request<{ result: CallResult }>("GET", `/api/calls/${enc(id)}`, { viewer, ...(signal ? { signal } : {}) }).then((r) => r.data.result),
    approval: (id: string, approve: boolean) => send<{ result: CallResult }>("POST", `/api/calls/${enc(id)}/approval`, { body: { approve } }),
    lines: (signal?: AbortSignal) => get<{ lines: LineView[] }>("/api/lines", signal),
    openLine: (b: NewLineBody) => send<{ line: LineView }>("POST", "/api/lines", { body: b }),
    requestLine: (b: NewLineBody) => send<{ line: LineView }>("POST", "/api/lines/request", { body: b }),
    approveLine: (id: string, changes: { allowedAnswers?: string[]; budgetBits?: number; askFirst?: boolean }) => send<{ line: LineView }>("POST", `/api/lines/${enc(id)}/approve`, { body: changes }),
    declineLine: (id: string) => send<{ line: LineView }>("POST", `/api/lines/${enc(id)}/decline`),
    releaseLine: (id: string) => send<{ line: LineView }>("POST", `/api/lines/${enc(id)}/release`),
    closeLine: (id: string) => send<{ line: LineView }>("DELETE", `/api/lines/${enc(id)}`),
    secrets: (signal?: AbortSignal) => get<{ secrets: SecretView[] }>("/api/secrets", signal),
    reseal: (key: string) => send<{ decision: string; secrets: SecretView[] }>("POST", `/api/secrets/${enc(key)}/reseal`),
    audit: (limit = 200, signal?: AbortSignal) => get<AuditView>(`/api/audit?limit=${limit}`, signal),
    settings: (signal?: AbortSignal) => get<SettingsView>("/api/settings", signal),
    putSettings: (body: Record<string, unknown>) => send<SettingsView>("PUT", "/api/settings", { body }),
    modelTest: (token: string) => send<{ reply: string; latencyMs: number; model: string; note?: string }>("POST", "/api/model/test", { token, viewer: null }),
    demoReset: (token: string) => send<{ ok: boolean }>("POST", "/api/demo/reset", { token, viewer: null }),
    /** Sandbox only: resets this visitor's own exchange to the seed. No token. */
    demoFresh: () => send<{ ok: boolean; epoch?: string }>("POST", "/api/demo/fresh", { viewer: null }),
    demoAdvance: (token: string) => send<{ ok: boolean }>("POST", "/api/demo/advance-clock", { token, viewer: null, body: { days: 7 } }),
  };
}
