import fc from "fast-check";
import { describe, it } from "vitest";
import { appendTicket } from "../audit";
import { knowledgeFor } from "../auditor";
import { routeCall } from "../routing";
import { emptyState, WINDOW_MS } from "../types";
import type { State, Ticket } from "../types";
import { ADMIN, ticketForViewer } from "../views";
import { CALLERS, CFO, OWNER, SECRET_KEY, scenario } from "./arbitraries";
import { lineIdOf, runDisclosure } from "./disclosure-harness";

const RUNS = { numRuns: 300 };

// Feature: core, Property 8: Floor
describe("P8 floor", () => {
  it("knowledge always contains the true value and never holds fewer values than the floor", () => {
    fc.assert(
      fc.property(scenario({ reseal: true }), (sc) => {
        const { steps } = runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops);
        return steps.every((st) => {
          const k = knowledgeFor(st.after, SECRET_KEY, "v1");
          return !!k && k.lo <= sc.truth && sc.truth <= k.hi && k.hi - k.lo + 1 >= sc.secret.floor;
        });
      }),
      RUNS,
    );
  });

  it("holds when many answers are routed first and delivered afterwards, in any order", () => {
    // Everyone asks, then the server answers in a shuffled order: the floor is re-checked at delivery.
    fc.assert(
      fc.property(scenario(), fc.array(fc.nat(10), { minLength: 5, maxLength: 30 }), (sc, picks) => {
        const asks = sc.ops.filter((o) => o.kind === "ask").map((o) => (o.kind === "ask" ? { ...o, answerNow: false } : o));
        const answers = picks.map((pick) => ({ kind: "answer" as const, pick }));
        const { state } = runDisclosure(sc.secret, sc.truth, sc.budgets, [...asks, ...answers]);
        const k = knowledgeFor(state, SECRET_KEY, "v1");
        return !!k && k.lo <= sc.truth && sc.truth <= k.hi && k.hi - k.lo + 1 >= sc.secret.floor;
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 9: Refusals don't peek
describe("P9 refusals don't peek", () => {
  it("two true values with the same answers so far get the same decision on the next question", () => {
    fc.assert(
      fc.property(scenario({ reseal: true }), fc.integer({ min: -8, max: 8 }), fc.nat(), (sc, delta, other) => {
        const { lo, hi } = sc.secret;
        const truthB = delta !== 0 ? Math.min(hi, Math.max(lo, sc.truth + delta)) : lo + (other % (hi - lo + 1));
        const a = runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops);
        const b = runDisclosure(sc.secret, truthB, sc.budgets, sc.ops);
        return a.steps.every((sa, i) => {
          const sb = b.steps[i];
          if (!sb || (sa.op.kind !== "ask" && sa.op.kind !== "again")) return true;
          // Same history of answers means the same state going in.
          if (JSON.stringify(sa.before) !== JSON.stringify(sb.before)) return true;
          return sa.decision === sb.decision && sa.value === sb.value;
        });
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 12: Repeats are free
describe("P12 repeats are free", () => {
  it("a repeat returns the cached value, charges 0, changes no line or knowledge, and is not counted", () => {
    fc.assert(
      fc.property(scenario({ reseal: true }), (sc) => {
        const { steps } = runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops);
        return steps
          .filter((s) => s.decision === "REPEAT")
          .every((s) => {
            const rec = s.after.calls[s.callId ?? ""];
            const lineId = rec?.lineId ?? "";
            const q = rec?.call.parsed;
            const key = q?.kind === "threshold" ? `${q.cacheKey}|${q.version}` : "";
            const cached = s.before.cache[lineId]?.entries[key];
            return (
              !!rec &&
              rec.counted === false &&
              rec.status === "ANSWERED" &&
              cached !== undefined &&
              s.value === cached &&
              rec.value === cached &&
              JSON.stringify(s.after.lines) === JSON.stringify(s.before.lines) &&
              JSON.stringify(s.after.knowledge) === JSON.stringify(s.before.knowledge) &&
              (s.after.chain.at(-1)?.payload as { chargedMillibits: number }).chargedMillibits === 0
            );
          });
      }),
      RUNS,
    );
  });

  it("any number of repeats leaves the line open, and the detector never fires on them", () => {
    fc.assert(
      fc.property(scenario(), fc.integer({ min: 3, max: 8 }), (sc, repeats) => {
        const { state, now } = runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops);
        for (const [callerIdx] of CALLERS.entries()) {
          const line = state.lines[lineIdOf(callerIdx)];
          const cache = state.cache[lineIdOf(callerIdx)];
          if (!line || !cache || line.status !== "OPEN" || cache.windowStart !== line.windowStart || now - line.windowStart >= WINDOW_MS) continue;
          // Find a question this line has answered in this window.
          const rec = Object.values(state.calls).find(
            (r) => r.lineId === line.id && r.status === "ANSWERED" && r.counted && r.call.parsed?.kind === "threshold" && cache.entries[`${r.call.parsed.cacheKey}|${r.call.parsed.version}`] === r.value,
          );
          if (!rec) continue;
          let s: State = state;
          for (let i = 0; i < repeats; i++) {
            const r = routeCall(s, { ...rec.call, id: `rep${callerIdx}-${i}`, text: `above RM${i * 7}, more than RM${i}` }, now);
            if (r.decision !== "REPEAT" || r.value !== rec.value) return false;
            s = r.state;
          }
          if (s.lines[line.id]?.status !== "OPEN" || s.lines[line.id]?.spentMillibits !== line.spentMillibits) return false;
        }
        return true;
      }),
      RUNS,
    );
  });
});

// Feature: core, Property 13: Receipts stay with the owner
describe("P13 receipts stay with the owner", () => {
  const viewers = fc.oneof(
    fc.constantFrom(...CALLERS, OWNER, CFO, ADMIN, "@secops", "@nobody", "", "Admin", " admin"),
    fc.string({ maxLength: 8 }),
  );

  it("evidence goes only to the target, its owners and admin", () => {
    fc.assert(
      fc.property(scenario(), fc.array(viewers, { minLength: 3, maxLength: 8 }), (sc, who) => {
        const { state } = runDisclosure(sc.secret, sc.truth, sc.budgets, sc.ops);
        const entitled = new Set([OWNER, CFO, ADMIN]);
        for (const t of state.chain) {
          for (const v of who) {
            const view = ticketForViewer(t, v, state);
            if (view.evidence && !entitled.has(v)) return false;
            if (t.evidence && entitled.has(v) && !view.evidence) return false;
          }
        }
        return true;
      }),
      RUNS,
    );
  });

  it("holds for tickets aimed at any target, whoever owns it", () => {
    const targets = fc.constantFrom("@finops", "@secops", "@devops", "@wenn");
    fc.assert(
      fc.property(targets, viewers, fc.array(fc.constantFrom("@finops", "@secops", "@devops", "@wenn", "@cfo", "@ciso"), { maxLength: 3 }), (target, viewer, owners) => {
        const state: State = {
          ...emptyState(),
          jacks: { [target]: { id: target, name: target, kind: "team", owners: [target, ...owners] } },
        };
        const evidence = [{ file: "f.csv", locator: "r1", sha256: "d".repeat(64) }];
        const t = appendTicket([], "DELIVERED", { decision: "DELIVERED", to: target, from: "@ana", chargedMillibits: 1000, value: "YES", evidence }, 1)[0] as Ticket;
        const view = ticketForViewer(t, viewer, state);
        const entitled = viewer === ADMIN || viewer === target || (owners as string[]).includes(viewer);
        return entitled ? view.evidence !== undefined : view.evidence === undefined;
      }),
      RUNS,
    );
  });
});
