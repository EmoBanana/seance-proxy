import { stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { verifyChain } from "../../core/audit";
import { displayBits } from "../../core/bits";
import { knowledgeFor, maxRevealedMillibits, reseal, revealedMillibits } from "../../core/auditor";
import { hasSealedTopic } from "../../core/sealed";
import { isOwnerOf, withTicket } from "../../core/state";
import { DAY_MS, type Secret } from "../../core/types";
import { ticketForViewer } from "../../core/views";
import type { App } from "../app";
import { bearerOf, HttpError, json, readBody, readQuery, safeEqual } from "../http";
import type { Settings } from "../types";
import { ADMIN, actorFor, route, viewer } from "./common";
import { narrowedBy } from "./derive";

const num = (n: number) => n.toLocaleString("en-US");

/** The extras joined onto a ticket (agent, parser, quota, juror). Never contents. */
function extrasOf(payload: unknown): { agent?: string; parser?: string; quota?: boolean; juror?: { verdict: string; reason: string; by: string } } {
  const p = (payload ?? {}) as Record<string, unknown>;
  const juror = p.juror as { verdict?: unknown; reason?: unknown; by?: unknown } | undefined;
  return {
    ...(typeof p.agent === "string" ? { agent: p.agent } : {}),
    ...(typeof p.parser === "string" ? { parser: p.parser } : {}),
    ...(p.quota === true ? { quota: true } : {}),
    ...(juror && typeof juror.verdict === "string" ? { juror: { verdict: String(juror.verdict), reason: String(juror.reason ?? ""), by: String(juror.by ?? "") } } : {}),
  };
}

const settingsBody = z.object({
  accessRequestUrl: z.union([z.string().trim().max(500), z.null()]).optional(),
  vaultFolders: z.record(z.string().regex(/^@[A-Za-z0-9_-]+$/), z.string().max(500)).optional(),
  sealed: z.object({ everyone: z.array(z.string().trim().min(1).max(60)).max(100), byJack: z.record(z.string(), z.array(z.string().trim().min(1).max(60)).max(100)) }).optional(),
  slackUsers: z.record(z.string().regex(/^[A-Z0-9]{2,20}$/), z.string().regex(/^@[A-Za-z0-9_-]+$/)).optional(),
});

export function adminApi(app: App) {
  const secretsFor = async (who: string) => {
    const s = app.store.state();
    const out = [];
    for (const secret of Object.values(s.secrets)) {
      if (who !== ADMIN && !isOwnerOf(s, secret.owner, who)) continue;
      let version = s.knowledge[secret.key]?.version ?? "";
      const vault = await app.vaults.get(secret.owner);
      const decl = vault?.status.state === "ok" ? vault.status.policy.secrets.find((d) => d.key === secret.key) : undefined;
      if (decl && vault?.files) {
        try {
          version = await vault.files.hash(decl.file);
        } catch {
          // keep the stored version
        }
      }
      const k = knowledgeFor(s, secret.key, version) ?? { lo: secret.lo, hi: secret.hi };
      const revealed = revealedMillibits(secret, k);
      const max = maxRevealedMillibits(secret);
      out.push({ ...secretView(secret, k, revealed, max), narrowedBy: narrowedBy(s, decl, secret.key, displayBits) });
    }
    return out;
  };

  return {
    audit: route(app, "audit", async (req) => {
      const who = viewer(app, req);
      const { limit } = readQuery(req, z.object({ limit: z.coerce.number().int().min(1).max(1000).optional() }));
      const s = app.store.state();
      const chain = s.chain;
      const slice = chain.slice(-(limit ?? 200));
      return json({
        verified: verifyChain(chain),
        total: chain.length,
        tickets: slice.map((t) => {
          const { lineId, callId } = (t.payload ?? {}) as { lineId?: unknown; callId?: unknown };
          // Which channel placed the call (slack, web or mcp). Only the channel, from the call the ticket names.
          const source = typeof callId === "string" ? app.store.results.get(callId)?.source : undefined;
          return { ...ticketForViewer(t, who, s), hash: t.hash, ...(typeof lineId === "string" ? { lineId } : {}), ...(source ? { source } : {}), ...extrasOf(t.payload) };
        }),
      });
    }),

    secrets: route(app, "secrets", async (req) => {
      const who = viewer(app, req);
      return json({ secrets: await secretsFor(who) });
    }),

    reseal: route(app, "secrets.reseal", async (req, params) => {
      const who = viewer(app, req);
      const key = params.key ?? "";
      const secret = app.store.state().secrets[key];
      if (!secret) throw new HttpError(404, "NO_SUCH_SECRET");
      const actor = actorFor(who, secret.owner);
      const r = await app.store.update((s) => {
        const out = reseal(s, key, actor, app.clock.now());
        return { state: out.state, result: out };
      });
      if (!r.ok) throw new HttpError(r.reason === "NOT_OWNER" ? 403 : 404, r.reason);
      return json({ decision: r.decision, secrets: await secretsFor(who) });
    }),

    settingsGet: route(app, "settings.get", async (req) => {
      viewer(app, req);
      return json(await settingsView(app));
    }),

    settingsPut: route(app, "settings.put", async (req) => {
      const who = viewer(app, req);
      if (app.config.mode === "sandbox") throw new HttpError(403, "READ_ONLY_IN_SANDBOX", "Settings are read-only in the sandbox.");
      const b = await readBody(req, settingsBody);
      const s = app.store.state();
      const current = app.store.settings();
      const next: Settings = { ...current, vaultFolders: { ...current.vaultFolders }, slackUsers: { ...current.slackUsers } };
      const changed: string[] = [];

      if (b.vaultFolders) {
        for (const [jack, folder] of Object.entries(b.vaultFolders)) {
          const person = app.store.people().find((p) => p.jack === jack && p.answeredBy === "vault");
          if (!person) throw new HttpError(404, "UNKNOWN_VAULT");
          if (who !== ADMIN && !isOwnerOf(s, jack, who)) throw new HttpError(403, "NOT_OWNER");
          if (folder === "") delete next.vaultFolders[jack];
          else {
            const full = path.resolve(app.config.root, folder);
            const info = await stat(full).catch(() => undefined);
            if (!info?.isDirectory()) throw new HttpError(400, "NOT_A_FOLDER");
            next.vaultFolders[jack] = full;
          }
          changed.push("vaultFolders");
        }
      }
      if (b.accessRequestUrl !== undefined) {
        if (who !== ADMIN) throw new HttpError(403, "ADMIN_ONLY");
        const u = b.accessRequestUrl;
        if (u === null || u === "") delete next.accessRequestUrl;
        else {
          if (!/^https?:\/\/[^\s]+$/i.test(u)) throw new HttpError(400, "INVALID_URL");
          next.accessRequestUrl = u;
        }
        changed.push("accessRequestUrl");
      }
      if (b.slackUsers) {
        if (who !== ADMIN) throw new HttpError(403, "ADMIN_ONLY");
        next.slackUsers = b.slackUsers;
        changed.push("slackUsers");
      }
      if (b.sealed) {
        if (who !== ADMIN) throw new HttpError(403, "ADMIN_ONLY");
        const sealed = { everyone: b.sealed.everyone, byJack: b.sealed.byJack };
        const clash = Object.values(s.lines).some((l) => hasSealedTopic(l.topics, sealed, l.to));
        if (clash) throw new HttpError(409, "SEALED_TOPIC_ON_A_LINE", "An existing line carries one of those terms. Close or change it first.");
        await app.store.update((st) => ({ state: { ...st, sealed }, result: undefined }));
        changed.push("sealed");
      }
      app.store.setSettings(next);
      if (b.vaultFolders) await app.vaults.syncSecrets();
      if (changed.length) {
        await app.store.update((st) => ({
          state: withTicket(st, "SETTINGS_CHANGED", { actor: who, keys: [...new Set(changed)], decision: "SETTINGS_CHANGED", chargedMillibits: 0 }, app.clock.now()),
          result: undefined,
        }));
      }
      return json(await settingsView(app));
    }),

    /** Provider, model name, status and quota left. Nothing else: no key, host or error text. */
    model: route(app, "model", async () => {
      const st = app.llm.status();
      const provider = app.llm.provider;
      const gem = app.config.mode === "sandbox" && provider === "gemini";
      const quotaLeftToday = gem ? app.quota.remainingToday() : undefined;
      const primary = provider === "ollama" ? app.config.ollamaModel : provider === "gemini" ? app.config.geminiModel : "rules";
      const fallbackModel = provider === "ollama" ? app.config.ollamaFallbackModel : provider === "gemini" ? app.config.geminiFallbackModel : undefined;
      let status: "ok" | "rules" | "down" | "unknown" = provider === "rules" ? "rules" : st.lastOk === true ? "ok" : st.lastOk === false ? "down" : "unknown";
      if (status === "unknown" && provider === "ollama") {
        const up = await Promise.race([app.llm.ping(), new Promise<false>((r) => setTimeout(() => r(false), 1500).unref?.())]);
        status = up === true ? "ok" : up === false ? "down" : "unknown";
      }
      return json({
        provider,
        model: st.lastModel ?? primary,
        ...(fallbackModel && fallbackModel !== primary ? { fallbackModel } : {}),
        status,
        ...(quotaLeftToday !== undefined ? { quotaLeftToday, quotaExhausted: quotaLeftToday === 0 } : {}),
      });
    }),

    /** Asks the provider one fixed question. Needs the demo admin token. */
    modelTest: route(app, "model.test", async (req) => {
      requireDemoToken(app, req);
      if (app.llm.provider === "rules") return json({ reply: "rules", latencyMs: 0, model: "rules" });
      const started = performance.now();
      const out = await app.llm.complete({ system: "You answer with a single word.", prompt: "Reply with the single word OK.", schema: { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] }, check: z.object({ reply: z.string() }) }, { ip: "model-test" });
      const latencyMs = Math.round(performance.now() - started);
      if (!out.ok) return json({ reply: "rules", latencyMs, model: "rules", note: out.reason });
      return json({ reply: out.json.reply.trim().split(/\s+/)[0]?.slice(0, 40) ?? "", latencyMs, model: out.model });
    }),

    health: route(app, "health", async () => {
      const reachable = await Promise.race([app.llm.ping(), new Promise<false>((r) => setTimeout(() => r(false), 2000).unref?.())]);
      const st = app.llm.status();
      return json({
        ok: true,
        mode: app.config.mode,
        provider: app.llm.provider,
        providerReachable: reachable,
        models: app.llm.provider === "ollama" ? [app.config.ollamaModel, app.config.ollamaFallbackModel] : app.llm.provider === "gemini" ? [app.config.geminiModel, app.config.geminiFallbackModel] : [],
        lastModel: st.lastModel ?? null,
        ...(st.lastError ? { lastError: st.lastError } : {}),
      });
    }),

    slackHeartbeat: route(app, "slack.heartbeat", async (req) => {
      const who = viewer(app, req);
      if (app.config.mode === "sandbox") throw new HttpError(403, "NO_SLACK_IN_SANDBOX");
      if (who !== ADMIN) throw new HttpError(403, "ADMIN_ONLY");
      app.exchange.heartbeat("slack");
      return json({ ok: true });
    }),

    demoReset: route(app, "demo.reset", async (req) => {
      requireDemoToken(app, req);
      await app.reset();
      return json({ ok: true, now: app.clock.now(), epoch: app.epoch });
    }),

    /** Sandbox only, no token: resets the caller's own room to the seed. The router has already picked that room. */
    demoFresh: route(app, "demo.fresh", async () => {
      if (app.config.mode !== "sandbox") throw new HttpError(403, "SANDBOX_ONLY", "Only the sandbox can start over.");
      await app.reset();
      return json({ ok: true, epoch: app.epoch });
    }),

    demoAdvance: route(app, "demo.advance-clock", async (req) => {
      requireDemoToken(app, req);
      const b = await readBody(req, z.object({ days: z.number().min(0).max(60).optional(), ms: z.number().int().min(0).max(60 * DAY_MS).optional() }));
      const add = b.ms ?? Math.round((b.days ?? 7) * DAY_MS);
      app.store.meta.set("clockOffset", (app.store.meta.get<number>("clockOffset") ?? 0) + add);
      return json({ ok: true, advancedMs: add, now: app.clock.now() });
    }),
  };
}

/** Demo routes need DEMO_ADMIN_TOKEN: disabled (404) when it is not configured, 401 when it is wrong. */
function requireDemoToken(app: App, req: Request): void {
  const expected = app.config.demoAdminToken;
  if (!expected) throw new HttpError(404, "NOT_FOUND");
  const given = bearerOf(req);
  if (!given || !safeEqual(given, expected)) throw new HttpError(401, "UNAUTHORIZED");
}

function secretView(secret: Secret, k: { lo: number; hi: number }, revealed: number, max: number) {
  const known = `RM${num(k.lo)}–${num(k.hi)}`;
  return {
    key: secret.key,
    label: secret.label,
    owner: secret.owner,
    declared: { lo: secret.lo, hi: secret.hi },
    floor: secret.floor,
    anyoneCouldKnow: { lo: k.lo, hi: k.hi, size: k.hi - k.lo + 1 },
    revealedMillibits: revealed,
    revealedBits: displayBits(revealed),
    maxBits: displayBits(max),
    summary: `${known} · ${displayBits(revealed)} of ${displayBits(max)} bits`,
  };
}

async function settingsView(app: App) {
  const s = app.store.state();
  const settings = app.store.settings();
  const sandbox = app.config.mode === "sandbox";
  const source = settings.accessRequestUrl ? "setting" : app.config.accessRequestUrl ? "env" : null;
  return {
    mode: app.config.mode,
    editable: app.config.mode === "local",
    accessRequestUrl: settings.accessRequestUrl ?? app.config.accessRequestUrl ?? null,
    accessRequestSource: source,
    sealed: { ...s.sealed, editable: app.config.mode === "local" },
    vaults: (await app.vaults.statuses()).map((v) => {
      const { folder, ...rest } = v;
      if (sandbox) return rest;
      return { ...rest, folder: path.relative(app.config.root, folder).startsWith("..") ? folder : path.relative(app.config.root, folder) };
    }),
    slackUsers: settings.slackUsers,
  };
}
