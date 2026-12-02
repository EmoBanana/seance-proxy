import { z } from "zod";
import { displayBits } from "../../core/bits";
import { clearCache } from "../../core/cache";
import { approveLine, closeLine, declineLine, openLine, releaseLine, requestLine } from "../../core/lines";
import { isOwnerOf, withTicket } from "../../core/state";
import { allowedAnswersSchema, MAX_REASON_LENGTH, type Line, type State } from "../../core/types";
import type { App } from "../app";
import { possessionOf, type Possession } from "./derive";
import { HttpError, json, readBody } from "../http";
import { ADMIN, actorFor, canActOn, route, viewer } from "./common";

export interface LineView extends Omit<Line, "reason"> {
  bitsLeftMillibits: number;
  bitsLeft: string;
  budgetBits: string;
  reason?: string;
  /** Why a possessed line was quarantined (reasons and counts, never values). */
  possession?: Possession;
}

/** The line as a viewer may see it: the asker's reason only goes to the asker, the target's owners and admin. */
export function lineView(l: Line, who: string, s: State): LineView {
  const left = Math.max(0, l.budgetMillibits - l.spentMillibits);
  const { reason, ...rest } = l;
  const mayRead = who === ADMIN || l.from === who || isOwnerOf(s, l.to, who);
  const possession = possessionOf(s, l);
  return { ...rest, bitsLeftMillibits: left, bitsLeft: displayBits(left), budgetBits: displayBits(l.budgetMillibits), ...(mayRead && reason ? { reason } : {}), ...(possession ? { possession } : {}) };
}

const jack = z.string().regex(/^@[A-Za-z0-9_-]{1,40}$/);
const bits = z.number().min(0).max(10_000);
const millibits = (b: number) => Math.round(b * 1000);

const draft = z.object({
  from: jack,
  to: jack,
  topics: z.array(z.string().min(1).max(60)).min(1).max(20),
  allowedAnswers: allowedAnswersSchema,
  budgetBits: bits,
  askFirst: z.boolean().optional(),
  expiresAt: z.number().int().positive().optional(),
});
const requestBody = draft.omit({ from: true }).extend({ from: jack.optional(), reason: z.string().trim().min(1).max(MAX_REASON_LENGTH), expiresAt: z.undefined().optional() });
const changes = z.object({ allowedAnswers: allowedAnswersSchema.optional(), budgetBits: bits.optional(), askFirst: z.boolean().optional() });
const patchBody = changes.extend({ topics: z.array(z.string().min(1)).min(1).optional(), status: z.literal("CLOSED").optional() });

const statusFor = (reason: string): number =>
  reason === "NOT_OWNER" || reason === "NOT_REQUESTER" ? 403 : reason === "NO_SUCH_LINE" ? 404 : reason === "NOT_REQUESTED" || reason === "NOT_RELEASABLE" || reason === "LINE_EXISTS" ? 409 : 400;

export function linesApi(app: App) {
  type Outcome = { ok: true; state: State; line: Line } | { ok: false; state: State; reason: string };
  /** One engine step plus its audit ticket, in a single serialised update so nothing can slip in between. */
  const act = async (type: string, actor: string, step: (s: State) => Outcome): Promise<Line> => {
    const r = await app.store.update<Outcome>((s) => {
      const o = step(s);
      if (!o.ok) return { state: s, result: o };
      const ticket = { lineId: o.line.id, from: o.line.from, to: o.line.to, actor, decision: type, chargedMillibits: 0 };
      return { state: withTicket(o.state, type, ticket, app.clock.now()), result: o };
    });
    if (!r.ok) throw new HttpError(statusFor(r.reason), r.reason);
    return r.line;
  };
  const known = (s: State, ...jacks: string[]) => {
    for (const j of jacks) if (!s.jacks[j]) throw new HttpError(404, "UNKNOWN_JACK", `Unknown jack ${j}.`);
  };
  const lineOr404 = (id: string | undefined): Line => {
    const l = app.store.state().lines[id ?? ""];
    if (!l) throw new HttpError(404, "NO_SUCH_LINE");
    return l;
  };
  return {
    list: route(app, "lines.list", async (req) => {
      const who = viewer(app, req);
      const s = app.store.state();
      return json({ lines: Object.values(s.lines).map((l) => lineView(l, who, s)).sort((a, b) => (a.id < b.id ? -1 : 1)) });
    }),

    /** The target (or one of its owners) opens a line directly. */
    create: route(app, "lines.create", async (req) => {
      const who = viewer(app, req);
      const b = await readBody(req, draft);
      known(app.store.state(), b.from, b.to);
      const id = `line-${app.clock.newId()}`;
      const actor = actorFor(who, b.to);
      const line = await act("LINE_OPENED", actor, (s) =>
        openLine(s, { id, from: b.from, to: b.to, topics: b.topics, allowedAnswers: b.allowedAnswers, budgetMillibits: millibits(b.budgetBits), askFirst: b.askFirst, expiresAt: b.expiresAt }, actor, app.clock.now()),
      );
      return json({ line: lineView(line, who, app.store.state()) }, 201);
    }),

    /** Owners can only tighten: fewer answers, fewer topics, fewer bits, ask first on; or close the line. */
    patch: route(app, "lines.patch", async (req, params) => {
      const who = viewer(app, req);
      const b = await readBody(req, patchBody);
      const actor = actorFor(who, lineOr404(params.id).to);
      const line = await act("LINE_UPDATED", actor, (s): Outcome => {
        const cur = s.lines[params.id ?? ""];
        if (!cur) return { ok: false, state: s, reason: "NO_SUCH_LINE" };
        if (!canActOn(s, who, cur.to)) return { ok: false, state: s, reason: "NOT_OWNER" };
        const notTightening: Outcome = { ok: false, state: s, reason: "NOT_TIGHTENING" };
        let next: Line = { ...cur };
        if (b.allowedAnswers) {
          if (!b.allowedAnswers.every((a) => cur.allowedAnswers.includes(a))) return notTightening;
          next.allowedAnswers = b.allowedAnswers;
        }
        if (b.topics) {
          if (!b.topics.every((t) => cur.topics.includes(t))) return notTightening;
          next.topics = b.topics;
        }
        if (b.budgetBits !== undefined) {
          if (millibits(b.budgetBits) > cur.budgetMillibits) return notTightening;
          next.budgetMillibits = millibits(b.budgetBits);
        }
        if (b.askFirst !== undefined) {
          if (!b.askFirst && cur.askFirst) return notTightening;
          next.askFirst = cur.askFirst || b.askFirst;
        }
        if (b.status === "CLOSED") next = { ...next, status: "CLOSED" };
        const base = b.allowedAnswers || b.topics ? clearCache(s, cur.id) : s;
        return { ok: true, state: { ...base, lines: { ...base.lines, [cur.id]: next } }, line: next };
      });
      return json({ line: lineView(line, who, app.store.state()) });
    }),

    remove: route(app, "lines.delete", async (req, params) => {
      const who = viewer(app, req);
      const actor = actorFor(who, lineOr404(params.id).to);
      const line = await act("LINE_CLOSED", actor, (s) => {
        const cur = s.lines[params.id ?? ""];
        if (cur && !canActOn(s, who, cur.to)) return { ok: false, state: s, reason: "NOT_OWNER" };
        return closeLine(s, params.id ?? "");
      });
      return json({ line: lineView(line, who, app.store.state()) });
    }),

    release: route(app, "lines.release", async (req, params) => {
      const who = viewer(app, req);
      const actor = actorFor(who, lineOr404(params.id).to);
      const line = await act("LINE_RELEASED", actor, (s) => {
        const cur = s.lines[params.id ?? ""];
        if (cur && !canActOn(s, who, cur.to)) return { ok: false, state: s, reason: "NOT_OWNER" };
        return releaseLine(s, params.id ?? "", app.clock.now());
      });
      return json({ line: lineView(line, who, app.store.state()) });
    }),

    /** The caller asks for a line. A reason is required; the owner decides. */
    request: route(app, "lines.request", async (req) => {
      const who = viewer(app, req);
      const b = await readBody(req, requestBody);
      const from = b.from ?? who;
      if (who !== ADMIN && from !== who) throw new HttpError(403, "NOT_REQUESTER");
      known(app.store.state(), from, b.to);
      const id = `line-${app.clock.newId()}`;
      const line = await act("LINE_REQUESTED", from, (s) =>
        requestLine(s, { id, from, to: b.to, topics: b.topics, allowedAnswers: b.allowedAnswers, budgetMillibits: millibits(b.budgetBits), askFirst: b.askFirst, reason: b.reason }, from, app.clock.now()),
      );
      return json({ line: lineView(line, who, app.store.state()) }, 201);
    }),

    approve: route(app, "lines.approve", async (req, params) => {
      const who = viewer(app, req);
      const b = await readBody(req, changes);
      const actor = actorFor(who, lineOr404(params.id).to);
      const line = await act("LINE_APPROVED", actor, (s) =>
        approveLine(s, params.id ?? "", actor, { allowedAnswers: b.allowedAnswers, askFirst: b.askFirst, ...(b.budgetBits !== undefined ? { budgetMillibits: millibits(b.budgetBits) } : {}) }, app.clock.now()),
      );
      return json({ line: lineView(line, who, app.store.state()) });
    }),

    decline: route(app, "lines.decline", async (req, params) => {
      const who = viewer(app, req);
      const actor = actorFor(who, lineOr404(params.id).to);
      const line = await act("LINE_DECLINED", actor, (s) => declineLine(s, params.id ?? "", actor, app.clock.now()));
      return json({ line: lineView(line, who, app.store.state()) });
    }),
  };
}
