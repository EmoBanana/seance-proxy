import type { App } from "../app";
import { getApp } from "../app";
import { json } from "../http";
import { adminApi } from "./admin";
import { agentsApi } from "./agents";
import { callsApi } from "./calls";
import type { Handler } from "./common";
import { familiarApi } from "./familiar";
import { linesApi } from "./lines";

export function createApi(app: App) {
  return { agents: agentsApi(app), calls: callsApi(app), lines: linesApi(app), admin: adminApi(app), familiar: familiarApi(app) };
}
export type Api = ReturnType<typeof createApi>;

const cache = new WeakMap<App, Api>();

/** Runs one handler on an app: `handle((api) => api.calls.post)`. The router passes the visitor's room; the default is the local app. */
export function handle(pick: (api: Api) => Handler, appOf: () => Promise<App> = getApp) {
  return async (req: Request, ctx?: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      const app = await appOf();
      let api = cache.get(app);
      if (!api) cache.set(app, (api = createApi(app)));
      return await pick(api)(req, ctx ? await ctx.params : {});
    } catch {
      return json({ error: "INTERNAL", message: "Something went wrong." }, 500);
    }
  };
}
