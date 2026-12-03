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

/** What the Next.js route files call: `export const POST = handle((api) => api.calls.post)`. */
export function handle(pick: (api: Api) => Handler) {
  return async (req: Request, ctx?: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      const app = await getApp();
      let api = cache.get(app);
      if (!api) cache.set(app, (api = createApi(app)));
      return await pick(api)(req, ctx ? await ctx.params : {});
    } catch {
      return json({ error: "INTERNAL", message: "Something went wrong." }, 500);
    }
  };
}
