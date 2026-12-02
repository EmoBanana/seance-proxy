import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isOwnerOf } from "../state";
import { routeCall } from "../routing";
import { hasSealedTopic, SEALED_REPLY } from "../sealed";
import { emptyState } from "../types";
import type { Call, ParsedQuestion, State } from "../types";
import { CALLERS, consentOps, scenario } from "./arbitraries";
import { runConsent } from "./consent-harness";
import { runDisclosure } from "./disclosure-harness";
import { cannotDeliver } from "./harness";

const RUNS = { numRuns: 300 };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Feature: core, Property 10: Neither confirm nor deny
describe("P10 neither confirm nor deny", () => {
  const SEALED = {
    everyone: ["layoff", "salar", "let people go", "breach"],
    byJack: { "@finops": ["investigation"], "@secops": ["pen test"] } as Record<string, string[]>,
  };
  const keywordCase = fc.constantFrom(
    ...[
      ["@wenn", "layoff"],
      ["@secops", "breach"],
      ["@devops", "let people go"],
      ["@finops", "investigation"],
      ["@secops", "pen test"],
      ["@finops", "salary"],
    ].map(([to, term]) => ({ to: to as string, term: term as string })),
  );
  const decorate = (term: string, upper: boolean, suffix: string, pre: string, post: string) =>
    `${pre} ${upper ? term.toUpperCase() : term}${suffix}${post}`;

  const parsedAny: fc.Arbitrary<ParsedQuestion | undefined> = fc.oneof(
    fc.constant(undefined),
    fc.constant<ParsedQuestion>({ kind: "none" }),
    fc.constant<ParsedQuestion>({ kind: "computed", questionId: "q", cacheKey: "k" }),
    fc.constant<ParsedQuestion>({ kind: "documents", cacheKey: "d" }),
    fc.constant<ParsedQuestion>({ kind: "threshold", questionId: "t", secretKey: "finops.q4.tools.remaining_rm", x: 10, negate: false, version: "v1", yes: "YES", no: "NO", cacheKey: "ge:10" }),
  );

  const sealedCall = fc.oneof(
    fc
      .record({
        k: keywordCase,
        upper: fc.boolean(),
        suffix: fc.constantFrom("", "s", "ed", "ing"),
        pre: fc.constantFrom("is", "are we", "tell me about", ""),
        post: fc.constantFrom("?", "!?", " (again)", ""),
        from: fc.constantFrom(...CALLERS, "@stranger"),
        topic: fc.constantFrom("tools", "release", "anything"),
        parsed: parsedAny,
      })
      .map((r): Call => ({
        id: "sealed-call",
        from: r.from,
        to: r.k.to,
        topic: r.topic,
        text: decorate(r.k.term, r.upper, r.suffix, r.pre, r.post),
        ...(r.parsed ? { parsed: r.parsed } : {}),
      })),
    fc
      .record({ from: fc.constantFrom(...CALLERS, "@stranger"), to: fc.constantFrom("@finops", "@wenn", "@nobody"), topic: fc.constantFrom("tools", "release"), text: fc.constantFrom("is the release on track?", "above RM50k?", "can we cover it?") })
      .map((r): Call => ({ id: "sealed-call", ...r, parsed: { kind: "sealed" } })),
  );

  it("gets the same decision, reply and zero charge whatever the lines, budgets, knowledge and true values", () => {
    fc.assert(
      fc.property(scenario({ reseal: true }), sealedCall, (sc, call) => {
        const busy: State = { ...runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops).state, sealed: SEALED };
        const bare: State = { ...emptyState(), sealed: SEALED };
        const a = routeCall(busy, call, 5);
        const b = routeCall(bare, call, 5);
        const payloadA = a.state.chain.at(-1)?.payload as { chargedMillibits: number };
        const payloadB = b.state.chain.at(-1)?.payload as { chargedMillibits: number };
        return (
          a.decision === "SEALED" &&
          b.decision === "SEALED" &&
          a.value === SEALED_REPLY &&
          b.value === SEALED_REPLY &&
          a.lineId === undefined &&
          b.lineId === undefined &&
          payloadA.chargedMillibits === 0 &&
          same(a.state.chain.at(-1)?.payload, b.state.chain.at(-1)?.payload) &&
          // Nothing was looked up or changed: no call recorded, no line, knowledge or cache touched.
          a.state.chain.length === busy.chain.length + 1 &&
          same(a.state.lines, busy.lines) &&
          same(a.state.calls, busy.calls) &&
          same(a.state.knowledge, busy.knowledge) &&
          same(a.state.cache, busy.cache) &&
          payloadB.chargedMillibits === 0
        );
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 11: Owner consent (and Property 3 extended to REQUESTED lines)
describe("P11 owner consent", () => {
  it("approval, opening or declining by anyone but the target or its owners leaves the state unchanged", () => {
    fc.assert(
      fc.property(consentOps, (ops) => {
        const { steps } = runConsent(ops);
        return steps.every((s) => {
          const op = s.op;
          if (op.kind === "approve" || op.kind === "decline") {
            const ids = Object.keys(s.before.lines);
            const line = ids.length ? s.before.lines[ids[op.pick % ids.length] as string] : undefined;
            const allowed = !!line && isOwnerOf(s.before, line.to, op.approver);
            return allowed || s.after === s.before;
          }
          if (op.kind === "open") return isOwnerOf(s.before, op.draft.to, op.actor) || s.after === s.before;
          if (op.kind === "request") return (op.asOwnRequester ? true : op.requester === op.draft.from) || s.after === s.before;
          return true;
        });
      }),
      RUNS,
    );
  });

  it("no line is live unless the target or one of its owners opened or approved it, and nothing is delivered on one that is not", () => {
    fc.assert(
      fc.property(consentOps, (ops) => {
        const { steps } = runConsent(ops);
        return steps.every((s) => {
          const live = Object.values(s.after.lines).every(
            (l) => l.status === "REQUESTED" ? l.approvedBy === undefined : l.approvedBy !== undefined && isOwnerOf(s.after, l.to, l.approvedBy) || l.status === "CLOSED",
          );
          if (!live) return false;
          if (s.decision === "DELIVERED" || s.decision === "CONNECT") {
            const rec = s.after.calls[s.callId ?? ""];
            const line = s.after.lines[rec?.lineId ?? ""];
            return !!line && line.approvedBy !== undefined && isOwnerOf(s.after, line.to, line.approvedBy);
          }
          return true;
        });
      }),
      RUNS,
    );
  });

  it("no line ever holds a sealed topic", () => {
    fc.assert(
      fc.property(consentOps, (ops) => {
        const { steps } = runConsent(ops);
        return steps.every((s) => Object.values(s.after.lines).every((l) => !hasSealedTopic(l.topics, s.after.sealed, l.to)));
      }),
      RUNS,
    );
  });

  it("generators exercise both sides: some requests and approvals succeed and some are refused", () => {
    const seen = { okApprove: 0, badApprove: 0, okRequest: 0, okOpen: 0, pending: 0 };
    for (const ops of fc.sample(consentOps, 200)) {
      for (const s of runConsent(ops).steps) {
        if (s.op.kind === "approve") s.ok ? seen.okApprove++ : seen.badApprove++;
        if (s.op.kind === "request" && s.ok) seen.okRequest++;
        if (s.op.kind === "open" && s.ok) seen.okOpen++;
        if (s.decision === "LINE_PENDING") seen.pending++;
      }
    }
    for (const [k, v] of Object.entries(seen)) expect(v, `${k}: ${JSON.stringify(seen)}`).toBeGreaterThan(3);
  });

  // Property 3, extended: REQUESTED lines join CLOSED, DEAD, POSSESSED and expired lines that never deliver.
  it("P3: REQUESTED, CLOSED, DEAD, POSSESSED and expired lines never connect, deliver or charge", () => {
    fc.assert(
      fc.property(consentOps, (ops) => {
        const { steps } = runConsent(ops);
        return steps.every((s) => {
          if (s.op.kind === "call" && s.decision === "CONNECT") {
            const line = s.after.lines[s.after.calls[s.callId ?? ""]?.lineId ?? ""];
            const was = line ? s.before.lines[line.id] : undefined;
            return !!was && !cannotDeliver(was, s.now);
          }
          if (s.op.kind === "answer" && s.callId && s.decision) {
            const was = s.before.lines[s.before.calls[s.callId]?.lineId ?? ""];
            if (!was || !cannotDeliver(was, s.now)) return true;
            return s.decision !== "DELIVERED" && s.charged === 0;
          }
          return true;
        });
      }),
      RUNS,
    );
  });
});
