import { z } from "zod";
import { ALLOWED_ANSWER_PATTERN } from "../../core/types";
import type { App } from "../app";
import { bearerOf, check, HttpError, json, readBody, safeEqual } from "../http";
import { route } from "./common";

export const FAMILIAR_ONLINE_MS = 60_000;

/** The jack a bearer token belongs to. Every configured token is compared, in constant time. */
export function jackForToken(app: App, token: string | undefined): string | undefined {
  if (!token) return undefined;
  let found: string | undefined;
  for (const [jack, expected] of Object.entries(app.config.familiarTokens)) {
    if (safeEqual(token, expected)) found = jack;
  }
  return found;
}

function authenticate(app: App, req: Request): string {
  const jack = jackForToken(app, bearerOf(req));
  if (!jack) throw new HttpError(401, "UNAUTHORIZED", "A valid familiar token is required.");
  return jack;
}

const answerBody = z.object({ callId: z.string().min(1).max(200), value: z.string().regex(ALLOWED_ANSWER_PATTERN) });

export function familiarApi(app: App) {
  return {
    calls: route(app, "familiar.calls", async (req) => {
      const jack = authenticate(app, req);
      const { jack: asked } = check(z.object({ jack: z.string().regex(/^@[A-Za-z0-9_-]+$/) }), { jack: new URL(req.url).searchParams.get("jack") ?? "" });
      if (asked !== jack) throw new HttpError(401, "UNAUTHORIZED", "A valid familiar token is required.");
      return json({ jack, calls: await app.exchange.familiarCalls(jack) });
    }),
    answer: route(app, "familiar.answer", async (req) => {
      const jack = authenticate(app, req);
      const body = await readBody(req, answerBody);
      const result = await app.exchange.familiarAnswer(jack, body.callId, body.value);
      if (!result) throw new HttpError(404, "NOT_QUEUED", "That call is not waiting for you.");
      return json({ result: { id: result.id, decision: result.decision, value: result.value, bits: result.bits } });
    }),
    pullPlugs: route(app, "familiar.pull-plugs", async (req) => {
      const jack = authenticate(app, req);
      return json({ jack, closed: await app.exchange.pullPlugs(jack) });
    }),
    heartbeat: route(app, "familiar.heartbeat", async (req) => {
      const jack = authenticate(app, req);
      app.exchange.heartbeat("familiar", jack);
      return json({ ok: true, jack });
    }),
  };
}
