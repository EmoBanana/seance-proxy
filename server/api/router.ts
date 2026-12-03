import { handle } from "./index";
import type { Api } from "./index";
import type { Handler } from "./common";
import { json } from "../http";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
interface Entry {
  method: Method;
  /** Path under /api, with `:name` for a parameter. */
  pattern: string;
  pick: (api: Api) => Handler;
}

/** Every API endpoint. One catch-all route file dispatches through this table, so a serverless host builds a single function. */
export const ROUTES: Entry[] = [
  { method: "GET", pattern: "agents/:jack/questions", pick: (a) => a.agents.questions },
  { method: "GET", pattern: "audit", pick: (a) => a.admin.audit },
  { method: "POST", pattern: "calls/:id/approval", pick: (a) => a.calls.approval },
  { method: "GET", pattern: "calls/:id", pick: (a) => a.calls.get },
  { method: "GET", pattern: "calls", pick: (a) => a.calls.list },
  { method: "POST", pattern: "calls", pick: (a) => a.calls.post },
  { method: "POST", pattern: "demo/advance-clock", pick: (a) => a.admin.demoAdvance },
  { method: "POST", pattern: "demo/reset", pick: (a) => a.admin.demoReset },
  { method: "POST", pattern: "familiar/answer", pick: (a) => a.familiar.answer },
  { method: "GET", pattern: "familiar/calls", pick: (a) => a.familiar.calls },
  { method: "POST", pattern: "familiar/heartbeat", pick: (a) => a.familiar.heartbeat },
  { method: "POST", pattern: "familiar/pull-plugs", pick: (a) => a.familiar.pullPlugs },
  { method: "GET", pattern: "health", pick: (a) => a.admin.health },
  { method: "POST", pattern: "integrations/slack/heartbeat", pick: (a) => a.admin.slackHeartbeat },
  { method: "POST", pattern: "lines/:id/approve", pick: (a) => a.lines.approve },
  { method: "POST", pattern: "lines/:id/decline", pick: (a) => a.lines.decline },
  { method: "POST", pattern: "lines/:id/release", pick: (a) => a.lines.release },
  { method: "POST", pattern: "lines/request", pick: (a) => a.lines.request },
  { method: "PATCH", pattern: "lines/:id", pick: (a) => a.lines.patch },
  { method: "DELETE", pattern: "lines/:id", pick: (a) => a.lines.remove },
  { method: "GET", pattern: "lines", pick: (a) => a.lines.list },
  { method: "POST", pattern: "lines", pick: (a) => a.lines.create },
  { method: "GET", pattern: "model", pick: (a) => a.admin.model },
  { method: "POST", pattern: "model/test", pick: (a) => a.admin.modelTest },
  { method: "POST", pattern: "secrets/:key/reseal", pick: (a) => a.admin.reseal },
  { method: "GET", pattern: "secrets", pick: (a) => a.admin.secrets },
  { method: "GET", pattern: "settings", pick: (a) => a.admin.settingsGet },
  { method: "PUT", pattern: "settings", pick: (a) => a.admin.settingsPut },
  { method: "GET", pattern: "state", pick: (a) => a.calls.state },
];

/** Literal segments beat parameters, so `lines/request` is not read as `lines/:id`. */
function match(pattern: string, segments: string[]): Record<string, string> | undefined {
  const parts = pattern.split("/");
  if (parts.length !== segments.length) return undefined;
  const params: Record<string, string> = {};
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] as string;
    const s = segments[i] as string;
    if (p.startsWith(":")) params[p.slice(1)] = s;
    else if (p !== s) return undefined;
  }
  return params;
}

export function resolveRoute(method: string, segments: string[]): { entry: Entry; params: Record<string, string> } | "method" | undefined {
  let pathMatched = false;
  let best: { entry: Entry; params: Record<string, string>; literals: number } | undefined;
  for (const entry of ROUTES) {
    const params = match(entry.pattern, segments);
    if (!params) continue;
    pathMatched = true;
    if (entry.method !== method) continue;
    const literals = entry.pattern.split("/").filter((p) => !p.startsWith(":")).length;
    if (!best || literals > best.literals) best = { entry, params, literals };
  }
  if (best) return { entry: best.entry, params: best.params };
  return pathMatched ? "method" : undefined;
}

export async function dispatch(req: Request, ctx: { params: Promise<{ path?: string[] }> }): Promise<Response> {
  const { path = [] } = await ctx.params;
  const segments = path.map((s) => decodeURIComponent(s));
  const found = resolveRoute(req.method, segments);
  if (found === undefined) return json({ error: "NOT_FOUND" }, 404);
  if (found === "method") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const { entry, params } = found;
  return handle(entry.pick)(req, { params: Promise.resolve(params) });
}
