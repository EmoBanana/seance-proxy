import { z } from "zod";
import { displayBits } from "../core/bits";
import { deliverAnswer } from "../core/ledger";
import { closeLine, isExpired } from "../core/lines";
import { precheck, routeCall, type PrecheckResult } from "../core/routing";
import { SEALED_REPLY } from "../core/sealed";
import { withCall, withTicket } from "../core/state";
import type { Call, Decision, Evidence, Line, State, TicketReason } from "../core/types";
import { computeAnswer } from "./agents/compute";
import { readDocuments } from "./agents/documents";
import { createParseMemo, parseQuestion, type ParseOutcome } from "./agents/parse";
import { heuristicJuror, runJuror } from "./juror";
import type { Config, Clock } from "./env";
import { log } from "./log";
import type { Llm } from "./llm/types";
import { findTargets, knownTargets, stripMentions } from "./mentions";
import type { Store } from "./store";
import { annotateTip } from "./ticket-extras";
import { CALL_SOURCES, type AnswerInfo, type CallResult, type JurorVerdict, type Person, type QueuedCall, type Routes } from "./types";
import type { VaultRegistry } from "./vaults";

export const FAMILIAR_TIMEOUT_MS = 3 * 60 * 1000;

export class ExchangeError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const placeCallSchema = z.object({
  callerJack: z.string().regex(/^@[A-Za-z0-9_-]{1,40}$/),
  text: z.string().trim().min(1).max(2000),
  source: z.enum(CALL_SOURCES),
  sourceRef: z.string().min(1).max(200),
  ip: z.string().max(100).optional(),
});
export type PlaceCallInput = z.infer<typeof placeCallSchema>;

export interface PlacePlan {
  /** Results as claimed: placeholders for new calls, the first result for a repeated `sourceRef`. */
  claimed: CallResult[];
  /** Runs every new call to its end (team calls answered, familiar calls queued). */
  run(): Promise<CallResult[]>;
  /** Set when the text named no known target. */
  knownTargets?: string[];
}

export interface FamiliarCallView {
  callId: string;
  caller: string;
  topic: string;
  question: string;
  allowedAnswers: string[];
  askFirst: boolean;
  bitsLeft: string;
  queuedAt: number;
  expiresAt?: number;
}

export interface ExchangeDeps {
  config: Config;
  clock: Clock;
  store: Store;
  llm: Llm;
  vaults: VaultRegistry;
}

export interface Exchange {
  accept(input: PlaceCallInput): Promise<PlacePlan>;
  placeCall(input: PlaceCallInput): Promise<CallResult[]>;
  sweep(): Promise<void>;
  familiarCalls(jack: string): Promise<FamiliarCallView[]>;
  /** The Familiar's answer goes through `deliverAnswer` like every other. */
  familiarAnswer(jack: string, callId: string, value: string): Promise<CallResult | undefined>;
  pullPlugs(jack: string): Promise<string[]>;
  pendingApprovals(owner: (jack: string) => boolean): Array<{ callId: string; to: string; from: string; topic: string; value: string }>;
  decideApproval(callId: string, approve: boolean): Promise<CallResult | undefined>;
  heartbeat(kind: "familiar" | "slack", jack?: string): void;
  heartbeatAt(kind: "familiar" | "slack", jack?: string): number | undefined;
}

const sealedTermsFor = (s: State, target: string): string[] => [...s.sealed.everyone, ...(s.sealed.byJack[target] ?? [])];

function lineFor(state: State, from: string, to: string, now: number): Line | undefined {
  const mine = Object.values(state.lines)
    .filter((l) => l.from === from && l.to === to)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return mine.find((l) => l.status === "OPEN" && !isExpired(l, now)) ?? mine[0];
}

const ROUTED: ReadonlySet<Decision | string> = new Set(["NO_LINE", "LINE_PENDING", "NOT_ANSWERABLE", "REFUSED_FLOOR"]);

export function createExchange(deps: ExchangeDeps): Exchange {
  const { config, clock, store, llm, vaults } = deps;
  const memo = createParseMemo();

  const people = (): Person[] => store.people();
  const personOf = (jack: string) => people().find((p) => p.jack === jack);
  const nameOf = (jack: string) => personOf(jack)?.name ?? jack;
  const bitsLeftOf = (line: Line | undefined) => (line ? displayBits(Math.max(0, line.budgetMillibits - line.spentMillibits)) : undefined);

  function routesFor(target: string, question: string): Routes {
    const template = store.settings().accessRequestUrl ?? config.accessRequestUrl;
    const routes: Routes = { requestLine: `/lines?request=${encodeURIComponent(target)}` };
    if (template && /^https?:\/\//i.test(template)) {
      routes.accessRequest = template.replaceAll("{owner}", encodeURIComponent(target)).replaceAll("{question}", encodeURIComponent(question));
    } else {
      routes.hint = `Ask ${nameOf(target)} to open a line, or use your normal access request.`;
    }
    return routes;
  }

  function replyText(r: CallResult): string {
    switch (r.decision) {
      case "SEALED":
        return SEALED_REPLY;
      case "DELIVERED":
      case "ALREADY_KNOWN":
      case "REPEAT":
        return `${r.value} · ${r.bits} bits`;
      case "NO_LINE":
        return `No line from ${r.from} to ${r.to}. Request one and the owner can approve it.`;
      case "LINE_PENDING":
        return `Your line request to ${r.to} is waiting for approval.`;
      case "TOPIC_BLOCKED":
        return `That topic is not on your line to ${r.to}.`;
      case "CLOSED":
        return `Your line to ${r.to} is closed.`;
      case "DEAD_LINE":
        return `Your line to ${r.to} is out of bits until next week.`;
      case "POSSESSED":
        return `Your line to ${r.to} is quarantined while the owner reviews the questions.`;
      case "NOT_ANSWERABLE":
        if (r.missing?.length) return `Include the ${r.missing.join(", ")} in your question.`;
        return r.answerable?.length ? `I can only answer: ${r.answerable.join(" · ")}` : `${r.to} has no questions it can answer on this line.`;
      case "REFUSED_FLOOR":
        return "That question is refused: the answer could narrow a protected value too far.";
      case "NOT_ANSWERING":
        return `${r.to} did not answer.`;
      case "PENDING_APPROVAL":
        return `Waiting for ${r.to}'s approval.`;
      case "REJECTED_VALUE":
        return "That answer is not one of the allowed answers, so nothing was sent.";
      case "DUPLICATE":
        return "That call was already answered.";
      default:
        return r.status === "PENDING" ? `Waiting for ${r.to}.` : "";
    }
  }

  function save(r: CallResult): CallResult {
    const withReply: CallResult = { ...r, updatedAt: clock.now() };
    const reply = replyText(withReply);
    const out = reply ? { ...withReply, reply } : withReply;
    store.results.put(out);
    const info: AnswerInfo = {
      ...(out.agent ? { agent: out.agent } : {}),
      ...(out.parser ? { parser: out.parser } : {}),
      ...(out.quota ? { quota: true } : {}),
      ...(out.juror ? { juror: out.juror } : {}),
    };
    if (Object.keys(info).length) store.answers.put(out.id, info);
    return out;
  }

  /** The call as the caller sees it. SEALED carries nothing but the fixed reply. */
  function refusal(base: CallResult, decision: Decision, extra: { value?: string; lineId?: string; line?: Line; outcome?: ParseOutcome; juror?: JurorVerdict; reasons?: TicketReason[] }): CallResult {
    if (decision === "SEALED") {
      // Only the fixed reply: nothing about the line, the topic or what parsed the question, so every sealed call looks the same.
      const { id, ref, source, from, to, text, createdAt } = base;
      return save({ id, ref, source, from, to, text, createdAt, updatedAt: createdAt, decision, status: "REFUSED", value: SEALED_REPLY, chargedMillibits: 0, bits: displayBits(0) });
    }
    const answered = decision === "REPEAT" || decision === "ALREADY_KNOWN";
    const r: CallResult = {
      ...base,
      decision,
      status: answered ? "ANSWERED" : "REFUSED",
      ...(extra.value !== undefined ? { value: extra.value } : {}),
      ...(extra.lineId ? { lineId: extra.lineId } : {}),
      ...(extra.line ? { bitsLeft: bitsLeftOf(extra.line) } : {}),
      chargedMillibits: 0,
      bits: displayBits(0),
      ...(extra.outcome?.topic && extra.outcome.topic !== "" ? { topic: extra.outcome.topic } : {}),
      ...(extra.outcome?.agent ? { parser: extra.outcome.agent } : {}),
      ...(extra.outcome?.quota ? { quota: true } : {}),
      ...(extra.juror ? { juror: extra.juror } : {}),
      ...(decision === "POSSESSED" && extra.reasons?.length ? { reasons: extra.reasons } : {}),
      ...(extra.outcome?.missing?.length ? { missing: extra.outcome.missing } : {}),
      ...(decision === "NOT_ANSWERABLE" && extra.outcome ? { answerable: extra.outcome.answerable } : {}),
      ...(ROUTED.has(decision) ? { routes: routesFor(base.to, stripMentions(base.text)) } : {}),
    };
    return save(r);
  }

  async function notAnswering(callId: string, note: string): Promise<CallResult | undefined> {
    const existing = store.results.get(callId);
    if (!existing) return undefined;
    await store.update((s) => {
      const rec = s.calls[callId];
      let next = rec ? withCall(s, callId, { ...rec, status: "REFUSED" }) : s;
      next = withTicket(
        next,
        "NOT_ANSWERING",
        { callId, from: existing.from, to: existing.to, topic: existing.topic, decision: "NOT_ANSWERING", chargedMillibits: 0, note, ...(existing.lineId ? { lineId: existing.lineId } : {}) },
        clock.now(),
      );
      return { state: next, result: undefined };
    });
    store.queue.remove(callId);
    return save({ ...existing, decision: "NOT_ANSWERING", status: "REFUSED", note });
  }

  /** Delivers through the engine and joins what answered onto the new ticket. */
  async function deliver(callId: string, value: string, evidence: Evidence[], info: AnswerInfo): Promise<CallResult> {
    const existing = store.results.get(callId) as CallResult;
    const out = await store.update((s) => {
      const r = deliverAnswer(s, callId, value, clock.now(), evidence);
      const state = annotateTip(r.state, { agent: info.agent, parser: info.parser, quota: info.quota ? true : undefined, juror: info.juror });
      return { state, result: { r, line: state.lines[s.calls[callId]?.lineId ?? ""] } };
    });
    const { r, line } = out;
    const decision = r.decision;
    const done = decision === "DELIVERED" || decision === "ALREADY_KNOWN";
    const result = save({
      ...existing,
      decision,
      status: done ? "ANSWERED" : "REFUSED",
      ...(r.value !== undefined ? { value: r.value } : { value: undefined }),
      chargedMillibits: r.chargedMillibits,
      bits: displayBits(r.chargedMillibits),
      bitsLeft: bitsLeftOf(line),
      ...(info.agent ? { agent: info.agent } : {}),
      ...(info.parser ? { parser: info.parser } : {}),
      ...(info.quota ? { quota: true } : {}),
      ...(info.juror ? { juror: info.juror } : {}),
      ...(decision === "REFUSED_FLOOR" ? { routes: routesFor(existing.to, stripMentions(existing.text)) } : {}),
    });
    if (decision !== "REJECTED_VALUE") store.queue.remove(callId);
    log({ event: "delivered", callId, decision, agent: info.agent, bits: result.bits });
    return result;
  }

  async function processTarget(base: CallResult, input: PlaceCallInput): Promise<CallResult> {
    const { from, to } = base;
    const t0 = clock.now();
    const line0 = lineFor(store.state(), from, to, t0);
    const call0: Call = { id: base.id, from, to, topic: line0?.topics[0] ?? "", text: input.text };

    // 1. precheck: sealed, no line, pending, closed, dead, possessed. No model runs and no vault value is read.
    const pre = await store.update<PrecheckResult>((s) => {
      const r = precheck(s, call0, t0);
      if (r.decision === "CONTINUE") return { state: s, result: r };
      const extras = r.decision === "SEALED" ? {} : { juror: heuristicJuror(input.text) };
      return { state: annotateTip(r.state, extras), result: r };
    });
    if (pre.decision !== "CONTINUE") {
      return refusal(base, pre.decision, {
        ...("value" in pre && pre.value !== undefined ? { value: pre.value } : {}),
        ...("lineId" in pre && pre.lineId ? { lineId: pre.lineId } : {}),
        line: line0,
        ...("reasons" in pre && pre.reasons ? { reasons: pre.reasons } : {}),
        juror: pre.decision === "SEALED" ? undefined : heuristicJuror(input.text),
      });
    }
    const line = line0 as Line;

    // 2. parse: the model sees the question, the topics and the templates, never vault data.
    const person = personOf(to);
    const isTeam = person?.answeredBy === "vault";
    const vault = isTeam ? await vaults.get(to) : undefined;
    let outcome: ParseOutcome;
    if (isTeam && !vault?.files) {
      outcome = { topic: line.topics[0] ?? "", parsed: { kind: "none" }, agent: "rules", params: {}, answerable: [] };
    } else {
      outcome = await parseQuestion({
        text: input.text,
        line,
        policy: vault?.status.state === "ok" ? vault.status.policy : undefined,
        files: vault?.files,
        sealedSubjects: sealedTermsFor(store.state(), to),
        llm,
        ip: input.ip,
        memo,
        freeText: !isTeam,
      });
    }

    // 3. route
    const juror0 = heuristicJuror(input.text);
    const call: Call = { id: base.id, from, to, topic: outcome.topic, text: input.text, ...(outcome.free ? {} : { parsed: outcome.parsed }) };
    const route = await store.update((s) => {
      const r = routeCall(s, call, clock.now());
      const extras =
        r.decision === "SEALED"
          ? {}
          : r.decision === "CONNECT"
            ? { parser: outcome.agent, quota: outcome.quota ? true : undefined }
            : { parser: outcome.agent, quota: outcome.quota ? true : undefined, juror: juror0 };
      return { state: annotateTip(r.state, extras), result: r };
    });
    const routedLine = store.state().lines[route.lineId ?? line.id];
    const withParse: CallResult = { ...base, topic: outcome.topic, lineId: line.id };
    if (route.decision !== "CONNECT") {
      return refusal(withParse, route.decision, { value: route.value, lineId: route.lineId, line: routedLine, outcome, juror: juror0, reasons: route.reasons });
    }

    // 4. answer
    const connected: CallResult = { ...withParse, parser: outcome.agent, ...(outcome.quota ? { quota: true } : {}), decision: "CONNECT", status: "PENDING", bitsLeft: bitsLeftOf(routedLine) };
    const jurorPromise = runJuror(input.text, { llm, mode: config.mode, juror: config.juror, ip: input.ip });
    const base2 = { parser: outcome.agent, ...(outcome.quota ? { quota: true } : {}) };

    if (person?.answeredBy === "familiar") {
      const juror = await jurorPromise;
      const queued: QueuedCall = { callId: base.id, jack: to, kind: "familiar", queuedAt: clock.now(), expiresAt: clock.now() + FAMILIAR_TIMEOUT_MS };
      store.queue.put(queued);
      return save({ ...connected, ...(juror ? { juror } : {}) });
    }
    if (!isTeam || !vault?.files) {
      await jurorPromise;
      return (await notAnswering(base.id, "NO_ANSWERER")) ?? connected;
    }

    let value: string;
    let evidence: Evidence[];
    let agent: string;
    let quota = outcome.quota;
    try {
      if (outcome.parsed.kind === "documents") {
        const d = await readDocuments({ text: input.text, topic: outcome.topic, allowedAnswers: line.allowedAnswers, files: vault.files, llm, now: clock.now(), ip: input.ip });
        if (!d) throw new Error("NO_ANSWER");
        ({ value, evidence, agent } = d);
        quota = quota || d.quota;
      } else {
        const c = await computeAnswer({ parsed: outcome.parsed, template: outcome.template, params: outcome.params, policy: vault.status.state === "ok" ? vault.status.policy : undefined, files: vault.files });
        ({ value, evidence } = c);
        agent = "code";
      }
    } catch (e) {
      await jurorPromise;
      const code = e instanceof Error && "code" in e ? String((e as { code: unknown }).code) : "NO_ANSWER";
      return (await notAnswering(base.id, code)) ?? connected;
    }
    const juror = await jurorPromise;
    const info: AnswerInfo = { agent, parser: base2.parser, ...(quota ? { quota: true } : {}), ...(juror ? { juror } : {}) };

    if (routedLine?.askFirst) {
      store.queue.put({ callId: base.id, jack: to, kind: "approval", queuedAt: clock.now(), proposed: { value, evidence } });
      await store.update((s) => ({
        state: withTicket(s, "PENDING_APPROVAL", { callId: base.id, from, to, topic: outcome.topic, decision: "PENDING_APPROVAL", chargedMillibits: 0, lineId: line.id, agent: info.agent, ...(juror ? { juror } : {}) }, clock.now()),
        result: undefined,
      }));
      return save({ ...connected, decision: "PENDING_APPROVAL", status: "PENDING", agent, ...(quota ? { quota: true } : {}), ...(juror ? { juror } : {}) });
    }
    return deliver(base.id, value, evidence, info);
  }

  async function accept(input: PlaceCallInput): Promise<PlacePlan> {
    const parsed = placeCallSchema.parse(input);
    await sweep();
    const ppl = people();
    if (!ppl.some((p) => p.jack === parsed.callerJack)) throw new ExchangeError(400, "UNKNOWN_CALLER");
    const { targets } = findTargets(parsed.text, { people: ppl, settings: store.settings(), source: parsed.source, caller: parsed.callerJack });
    if (targets.length === 0) return { claimed: [], run: async () => [], knownTargets: knownTargets({ people: ppl, source: parsed.source, caller: parsed.callerJack }) };

    const claimed: CallResult[] = [];
    const work: Array<() => Promise<CallResult>> = [];
    const now = clock.now();
    for (const to of targets) {
      const ref = `${parsed.source}:${parsed.sourceRef}:${to}`;
      const existing = store.results.byRef(ref);
      if (existing) {
        claimed.push(existing);
        continue;
      }
      const base: CallResult = {
        id: clock.newId(),
        ref,
        source: parsed.source,
        from: parsed.callerJack,
        to,
        text: parsed.text,
        decision: "CONNECT",
        status: "PENDING",
        chargedMillibits: 0,
        bits: displayBits(0),
        createdAt: now,
        updatedAt: now,
      };
      store.results.put(base);
      claimed.push(base);
      work.push(async () => {
        try {
          return await processTarget(base, parsed);
        } catch (e) {
          log({ event: "call_failed", callId: base.id, code: e instanceof Error ? e.name : "Error" });
          return (await notAnswering(base.id, "INTERNAL_ERROR")) ?? base;
        }
      });
    }
    return {
      claimed,
      run: async () => {
        const done = await Promise.all(work.map((w) => w()));
        const byId = new Map(done.map((d) => [d.id, d]));
        return claimed.map((c) => byId.get(c.id) ?? store.results.get(c.id) ?? c);
      },
    };
  }

  async function sweep(): Promise<void> {
    const now = clock.now();
    for (const q of store.queue.all()) {
      if (q.kind === "familiar" && q.expiresAt !== undefined && q.expiresAt <= now) await notAnswering(q.callId, "FAMILIAR_TIMEOUT");
    }
  }

  const exchange: Exchange = {
    accept,
    async placeCall(input) {
      const plan = await accept(input);
      return plan.run();
    },
    sweep,
    async familiarCalls(jack) {
      await sweep();
      const state = store.state();
      const out: FamiliarCallView[] = [];
      for (const q of store.queue.all()) {
        if (q.kind !== "familiar" || q.jack !== jack) continue;
        const r = store.results.get(q.callId);
        const line = r ? state.lines[r.lineId ?? ""] : undefined;
        if (!r || !line) continue;
        out.push({
          callId: q.callId,
          caller: nameOf(r.from),
          topic: r.topic ?? line.topics[0] ?? "",
          question: stripMentions(r.text),
          allowedAnswers: [...line.allowedAnswers],
          askFirst: line.askFirst,
          bitsLeft: bitsLeftOf(line) ?? "0",
          queuedAt: q.queuedAt,
          ...(q.expiresAt !== undefined ? { expiresAt: q.expiresAt } : {}),
        });
      }
      return out.sort((a, b) => a.queuedAt - b.queuedAt);
    },
    async familiarAnswer(jack, callId, value) {
      await sweep();
      const q = store.queue.get(callId);
      if (!q || q.kind !== "familiar" || q.jack !== jack) return undefined;
      const r = store.results.get(callId);
      return deliver(callId, value, [], { ...(r?.parser ? { parser: r.parser } : {}), agent: `familiar:${jack}`, ...(r?.juror ? { juror: r.juror } : {}), ...(r?.quota ? { quota: true } : {}) });
    },
    async pullPlugs(jack) {
      const closed: string[] = [];
      await store.update((s) => {
        let next = s;
        for (const l of Object.values(s.lines)) {
          if (l.to !== jack || l.status === "CLOSED") continue;
          const r = closeLine(next, l.id);
          if (r.ok) {
            next = r.state;
            closed.push(l.id);
          }
        }
        if (closed.length) next = withTicket(next, "PLUGS_PULLED", { to: jack, lineIds: closed, decision: "CLOSED", chargedMillibits: 0 }, clock.now());
        return { state: next, result: undefined };
      });
      for (const q of store.queue.all().filter((x) => x.jack === jack && x.kind === "familiar")) await notAnswering(q.callId, "PLUGS_PULLED");
      return closed;
    },
    pendingApprovals(isOwner) {
      return store.queue
        .all()
        .filter((q) => q.kind === "approval" && q.proposed && isOwner(q.jack))
        .map((q) => {
          const r = store.results.get(q.callId) as CallResult;
          return { callId: q.callId, to: q.jack, from: r.from, topic: r.topic ?? "", value: (q.proposed as NonNullable<QueuedCall["proposed"]>).value };
        });
    },
    async decideApproval(callId, approve) {
      const q = store.queue.get(callId);
      if (!q || q.kind !== "approval" || !q.proposed) return undefined;
      const r = store.results.get(callId) as CallResult;
      if (!approve) {
        store.queue.remove(callId);
        return notAnswering(callId, "OWNER_DECLINED");
      }
      return deliver(callId, q.proposed.value, q.proposed.evidence, { ...(r.agent ? { agent: r.agent } : {}), ...(r.parser ? { parser: r.parser } : {}), ...(r.quota ? { quota: true } : {}), ...(r.juror ? { juror: r.juror } : {}) });
    },
    heartbeat(kind, jack) {
      store.meta.set(`hb:${kind}${jack ? `:${jack}` : ""}`, clock.now());
    },
    heartbeatAt(kind, jack) {
      return store.meta.get<number>(`hb:${kind}${jack ? `:${jack}` : ""}`);
    },
  };
  return exchange;
}
