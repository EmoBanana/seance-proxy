import { z } from "zod";
import { isOwnerOf } from "../../core/state";
import type { App } from "../app";
import { ExchangeError, placeCallSchema } from "../exchange";
import { HttpError, json, clientIp, readBody, readQuery } from "../http";
import type { CallResult } from "../types";
import { ADMIN, canActOn, route, viewer } from "./common";
import { FAMILIAR_ONLINE_MS } from "./familiar";
import { lineView } from "./lines";

export const WAIT_MS = 25_000;
export const SLACK_ONLINE_MS = 60_000;

const postCalls = placeCallSchema.omit({ ip: true }).extend({ wait: z.boolean().optional() });

/** A call is visible to its caller, to the target's owners and to admin. */
export function visibleTo(app: App, r: CallResult, who: string): boolean {
  return who === ADMIN || r.from === who || isOwnerOf(app.store.state(), r.to, who);
}

export function callsApi(app: App) {
  const sleep = (ms: number) => new Promise<"timeout">((res) => setTimeout(() => res("timeout"), ms).unref?.());

  return {
    post: route(app, "calls.post", async (req) => {
      const who = viewer(app, req);
      const body = await readBody(req, postCalls);
      if (who !== ADMIN && body.callerJack !== who) throw new HttpError(403, "NOT_YOUR_IDENTITY", "You can only place calls as yourself.");
      const { wait, ...input } = body;
      let plan;
      try {
        plan = await app.exchange.accept({ ...input, ip: clientIp(req) });
      } catch (e) {
        if (e instanceof ExchangeError) throw new HttpError(e.status, e.code);
        throw e;
      }
      if (plan.claimed.length === 0) {
        return json({ error: "NO_TARGET", message: "Tag someone, for example @finops.", knownTargets: plan.knownTargets ?? [] }, 400);
      }
      const work = plan.run().catch(() => plan.claimed);
      if (wait) {
        const done = await Promise.race([work, sleep(WAIT_MS)]);
        if (done !== "timeout") return json({ results: done });
        return json({ results: plan.claimed.map((c) => app.store.results.get(c.id) ?? c), pending: true }, 202);
      }
      return json({ results: plan.claimed, pending: true }, 202);
    }),

    list: route(app, "calls.list", async (req) => {
      const who = viewer(app, req);
      const { since } = readQuery(req, z.object({ since: z.coerce.number().int().min(0).optional() }));
      await app.exchange.sweep();
      return json({ now: app.clock.now(), results: app.store.results.since(since ?? 0).filter((r) => visibleTo(app, r, who)) });
    }),

    get: route(app, "calls.get", async (req, params) => {
      const who = viewer(app, req);
      await app.exchange.sweep();
      const r = app.store.results.get(params.id ?? "");
      if (!r || !visibleTo(app, r, who)) throw new HttpError(404, "NOT_FOUND");
      return json({ result: r });
    }),

    /** The owner of a team calls approves or declines an ask-first answer. */
    approval: route(app, "calls.approval", async (req, params) => {
      const who = viewer(app, req);
      const { approve } = await readBody(req, z.object({ approve: z.boolean() }));
      const r = app.store.results.get(params.id ?? "");
      if (!r) throw new HttpError(404, "NOT_FOUND");
      if (!canActOn(app.store.state(), who, r.to)) throw new HttpError(403, "NOT_OWNER");
      const done = await app.exchange.decideApproval(r.id, approve);
      if (!done) throw new HttpError(404, "NOT_WAITING");
      return json({ result: done });
    }),

    state: route(app, "state", async (req) => {
      const who = viewer(app, req);
      await app.exchange.sweep();
      const s = app.store.state();
      const now = app.clock.now();
      const owns = (jack: string) => who === ADMIN || isOwnerOf(s, jack, who);
      const lines = Object.values(s.lines)
        .map((l) => lineView(l, who, s))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      const familiar: Record<string, boolean> = {};
      for (const p of app.store.people()) {
        if (p.answeredBy !== "familiar") continue;
        const at = app.exchange.heartbeatAt("familiar", p.jack);
        familiar[p.jack] = at !== undefined && now - at <= FAMILIAR_ONLINE_MS;
      }
      const slackAt = app.exchange.heartbeatAt("slack");
      return json({
        mode: app.config.mode,
        epoch: app.epoch,
        viewer: who,
        now,
        jacks: app.store.people().map((p) => ({ id: p.jack, name: p.name, kind: p.kind, answeredBy: p.answeredBy, tags: p.tags ?? [], ...(p.panel ? { panel: p.panel } : {}) })),
        owns: app.store.people().filter((p) => owns(p.jack)).map((p) => p.jack),
        lines,
        pendingCalls: app.store.results.since(0).filter((r) => r.status === "PENDING" && visibleTo(app, r, who)),
        requests: lines.filter((l) => l.status === "REQUESTED" && (owns(l.to) || l.from === who)),
        approvals: app.exchange.pendingApprovals(owns),
        status: {
          model: { provider: app.llm.provider, ...app.llm.status() },
          slack: { online: slackAt !== undefined && now - slackAt <= SLACK_ONLINE_MS },
          familiar,
          ...(app.config.mode === "sandbox" && app.config.provider === "gemini" ? { quotaLeftToday: app.quota.remainingToday() } : {}),
        },
      });
    }),
  };
}

