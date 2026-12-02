import fc from "fast-check";
import type { Call, Jack, Knowledge, LineDraft, ParsedQuestion, Secret } from "../types";

export const JACKS: Jack[] = [
  { id: "@ana", name: "Ana", kind: "person" },
  { id: "@ben", name: "Ben", kind: "person" },
  { id: "@wenn", name: "Wenn", kind: "person" },
  { id: "@finops", name: "FinOps", kind: "team" },
];
export const JACK_IDS = JACKS.map((j) => j.id);
export const TOPICS = ["tools", "release"];
/** Small world on purpose, so random calls often land on a line. */
export const callerId = fc.constantFrom("@ana", "@ben");
export const targetId = fc.constantFrom("@wenn", "@finops");

export const jackId = fc.constantFrom(...JACK_IDS);
export const topic = fc.constantFrom(...TOPICS);

const WORDS = ["YES", "NO", "ON_TRACK", "AT_RISK", "LATE", "QUOTE_RM12K", "COMPLIANT", "UNKNOWN", "MAYBE"];

/** 2 to 6 unique allowed answers. */
export const allowedAnswers = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 2, maxLength: 6 });

/** Plain questions, some with threshold phrases and amounts (probe bait). */
export const questionText = fc.constantFrom(
  "is the release on track?",
  "are we compliant?",
  "is there more than RM50k left?",
  "above RM25k?",
  "less than 37.5k?",
  "at least RM 37.5k?",
  "between 10,000 and 20,000?",
  "what should we quote?",
);

export const lineDraft = (id: string): fc.Arbitrary<LineDraft> =>
  fc.record({
    id: fc.constant(id),
    from: callerId,
    to: targetId,
    topics: fc.uniqueArray(topic, { minLength: 1, maxLength: 2 }),
    allowedAnswers,
    budgetMillibits: fc.integer({ min: 0, max: 12000 }),
    askFirst: fc.boolean(),
  });

export const callFor = (id: string): fc.Arbitrary<Call> =>
  fc.record({ id: fc.constant(id), from: callerId, to: targetId, topic, text: questionText });

export type Op =
  | { kind: "open"; draft: LineDraft; asOwner: boolean; other: string }
  | { kind: "call"; call: Call }
  | { kind: "answer"; callIndex: number; pick: number; junk: string }
  | { kind: "advance"; ms: number }
  | { kind: "close"; lineIndex: number }
  | { kind: "release"; lineIndex: number };

const HOUR = 3_600_000;

/** A random operation sequence; ids are derived from position so they are unique. */
export const ops = (opts: { maxLength?: number } = {}): fc.Arbitrary<Op[]> =>
  fc
    .array(
      fc.oneof(
        { weight: 2, arbitrary: fc.constant("open" as const) },
        { weight: 9, arbitrary: fc.constant("call" as const) },
        { weight: 8, arbitrary: fc.constant("answer" as const) },
        { weight: 3, arbitrary: fc.constant("advance" as const) },
        { weight: 1, arbitrary: fc.constant("close" as const) },
        { weight: 1, arbitrary: fc.constant("release" as const) },
      ),
      { minLength: 10, maxLength: opts.maxLength ?? 40 },
    )
    .chain((body) =>
      fc.integer({ min: 1, max: 3 }).map((n) => [...Array<"open">(n).fill("open"), ...body]),
    )
    .chain((kinds) =>
      fc.tuple(
        ...kinds.map((k, i): fc.Arbitrary<Op> => {
          switch (k) {
            case "open":
              return fc
                .record({ draft: lineDraft(`L${i}`), asOwner: fc.oneof({ weight: 4, arbitrary: fc.constant(true) }, { weight: 1, arbitrary: fc.constant(false) }), other: jackId })
                .map((r) => ({ kind: "open", ...r }));
            case "call":
              return callFor(`C${i}`).map((call) => ({ kind: "call", call }));
            case "answer":
              return fc
                .record({ callIndex: fc.nat(40), pick: fc.integer({ min: -1, max: 10 }), junk: fc.string({ maxLength: 8 }) })
                .map((r) => ({ kind: "answer", ...r }));
            case "advance":
              return fc
                .oneof(fc.integer({ min: 0, max: 3 * HOUR }), fc.integer({ min: 0, max: 9 * 24 * HOUR }))
                .map((ms) => ({ kind: "advance", ms }));
            case "close":
              return fc.nat(40).map((lineIndex) => ({ kind: "close", lineIndex }));
            default:
              return fc.nat(40).map((lineIndex) => ({ kind: "release", lineIndex }));
          }
        }),
      ),
    );

// ---------------------------------------------------------------------------------------------
// Part 2: secrets, knowledge, threshold questions and multi-caller disclosure scenarios
// ---------------------------------------------------------------------------------------------
export const SECRET_KEY = "finops.q4.tools.remaining_rm";
export const OWNER = "@finops";
export const CFO = "@cfo";
export const CALLERS = ["@ana", "@ben", "@cara"] as const;

/** A valid secret (hi - lo + 1 >= floor > 0) kept small so sequences narrow it quickly. */
export const secretArb: fc.Arbitrary<Secret> = fc
  .record({ lo: fc.integer({ min: 0, max: 50 }), floor: fc.integer({ min: 1, max: 60 }), extra: fc.integer({ min: 0, max: 300 }) })
  .map(({ lo, floor, extra }) => ({ key: SECRET_KEY, owner: OWNER, label: "Tools left", lo, hi: lo + floor - 1 + extra, floor }));

export const trueValueFor = (s: Secret): fc.Arbitrary<number> => fc.integer({ min: s.lo, max: s.hi });

/** Knowledge somewhere inside the declared range (any interval, not necessarily floor-respecting). */
export const knowledgeArb = (s: Secret): fc.Arbitrary<Knowledge> =>
  fc
    .tuple(fc.integer({ min: s.lo, max: s.hi }), fc.integer({ min: s.lo, max: s.hi }))
    .map(([a, b]) => ({ key: s.key, lo: Math.min(a, b), hi: Math.max(a, b), version: "v1" }));

type Threshold = Extract<ParsedQuestion, { kind: "threshold" }>;

/** Mostly a few interesting points (so questions repeat and edges get hit), sometimes anywhere. */
const thresholdX = (s: Secret): fc.Arbitrary<number> => {
  const size = s.hi - s.lo + 1;
  const pool = [s.lo - 1, s.lo, s.lo + s.floor, s.lo + Math.floor(size / 4), s.lo + Math.floor(size / 3), s.lo + Math.floor(size / 2), s.lo + Math.floor((2 * size) / 3), s.lo + Math.floor((3 * size) / 4), s.hi - s.floor + 1, s.hi + 1, s.hi + 2];
  return fc.oneof({ weight: 4, arbitrary: fc.constantFrom(...pool) }, { weight: 1, arbitrary: fc.integer({ min: s.lo - 2, max: s.hi + 3 }) });
};

export const thresholdFor = (s: Secret, version = "v1"): fc.Arbitrary<Threshold> =>
  fc
    .record({ x: thresholdX(s), negate: fc.boolean() })
    .map(({ x, negate }) => ({
      kind: "threshold" as const,
      questionId: `q-${x}-${negate ? "n" : "p"}`,
      secretKey: s.key,
      x,
      negate,
      version,
      yes: "YES",
      no: "NO",
      cacheKey: `ge:${x}:${negate ? "n" : "p"}`,
    }));

export type DOp =
  | { kind: "ask"; caller: number; q: Threshold; probing: boolean; answerNow: boolean }
  | { kind: "again"; caller: number; pick: number; probing: boolean; answerNow: boolean }
  | { kind: "answer"; pick: number }
  | { kind: "advance"; ms: number }
  | { kind: "release"; caller: number }
  | { kind: "reseal" };

export interface Scenario {
  secret: Secret;
  truth: number;
  budgets: number[];
  ops: DOp[];
}

export const disclosureOps = (s: Secret, opts: { maxLength?: number; reseal?: boolean } = {}): fc.Arbitrary<DOp[]> =>
  fc.array(
    fc.oneof(
      {
        weight: 10,
        arbitrary: fc
          .record({ caller: fc.nat(CALLERS.length - 1), q: thresholdFor(s), probing: fc.boolean(), answerNow: fc.boolean() })
          .map((r): DOp => ({ kind: "ask", ...r })),
      },
      {
        weight: 4,
        arbitrary: fc
          .record({ caller: fc.nat(CALLERS.length - 1), pick: fc.nat(20), probing: fc.boolean(), answerNow: fc.boolean() })
          .map((r): DOp => ({ kind: "again", ...r })),
      },
      { weight: 9, arbitrary: fc.nat(10).map((pick): DOp => ({ kind: "answer", pick })) },
      {
        weight: 3,
        arbitrary: fc
          .oneof(
            { weight: 4, arbitrary: fc.integer({ min: 0, max: 4 * 60_000 }) },
            { weight: 1, arbitrary: fc.integer({ min: 0, max: 9 * 24 * HOUR }) },
          )
          .map((ms): DOp => ({ kind: "advance", ms })),
      },
      { weight: 2, arbitrary: fc.nat(CALLERS.length - 1).map((caller): DOp => ({ kind: "release", caller })) },
      ...(opts.reseal ? [{ weight: 1, arbitrary: fc.constant<DOp>({ kind: "reseal" }) }] : []),
    ),
    { minLength: 12, maxLength: opts.maxLength ?? 60 },
  );

export const scenario = (opts: { maxLength?: number; reseal?: boolean } = {}): fc.Arbitrary<Scenario> =>
  secretArb.chain((secret) =>
    fc.record({
      secret: fc.constant(secret),
      truth: trueValueFor(secret),
      budgets: fc.array(fc.integer({ min: 2000, max: 40_000 }), { minLength: CALLERS.length, maxLength: CALLERS.length }),
      ops: disclosureOps(secret, opts),
    }),
  );

// ---------------------------------------------------------------------------------------------
// Consent: requests, approvals and openings by any actor, mixed with calls and answers
// ---------------------------------------------------------------------------------------------
export const CONSENT_SEALED = {
  everyone: ["layoff", "let people go"],
  byJack: { "@secops": ["compliance"] } as Record<string, string[]>,
};
export const CONSENT_TOPICS = ["tools", "release", "compliance", "layoffs"];
export const CONSENT_ACTORS = ["@ana", "@ben", "@finops", "@cfo", "@secops", "@nobody"];
const actor = fc.constantFrom(...CONSENT_ACTORS);
const asker = fc.constantFrom("@ana", "@ben");
const consentTarget = fc.constantFrom("@finops", "@secops");

const consentDraft = (id: string): fc.Arbitrary<LineDraft> =>
  fc.record({
    id: fc.constant(id),
    from: asker,
    to: consentTarget,
    topics: fc.uniqueArray(fc.constantFrom(...CONSENT_TOPICS), { minLength: 1, maxLength: 2 }),
    allowedAnswers,
    budgetMillibits: fc.integer({ min: 0, max: 12_000 }),
    askFirst: fc.boolean(),
    reason: fc.string({ maxLength: 12 }),
  });

export type COp =
  | { kind: "request"; draft: LineDraft; requester: string; asOwnRequester: boolean }
  | { kind: "approve"; pick: number; approver: string; changes: { keep: number; budget?: number; askFirst?: boolean } }
  | { kind: "decline"; pick: number; approver: string }
  | { kind: "open"; draft: LineDraft; actor: string }
  | { kind: "call"; call: Call }
  | { kind: "answer"; pick: number; junk: string }
  | { kind: "advance"; ms: number };

export const consentOps: fc.Arbitrary<COp[]> = fc
  .array(
    fc.constantFrom("request", "request", "approve", "approve", "decline", "open", "call", "call", "call", "answer", "answer", "advance"),
    { minLength: 12, maxLength: 45 },
  )
  .chain((kinds) =>
    fc.tuple(
      ...kinds.map((k, i): fc.Arbitrary<COp> => {
        switch (k) {
          case "request":
            return fc.record({ draft: consentDraft(`L${i}`), requester: actor, asOwnRequester: fc.boolean() }).map((r) => ({ kind: "request", ...r }));
          case "approve":
            return fc
              .record({
                pick: fc.nat(30),
                approver: actor,
                changes: fc.record({ keep: fc.integer({ min: 0, max: 6 }), budget: fc.option(fc.integer({ min: 0, max: 14_000 }), { nil: undefined }), askFirst: fc.option(fc.boolean(), { nil: undefined }) }),
              })
              .map((r) => ({ kind: "approve", ...r }));
          case "decline":
            return fc.record({ pick: fc.nat(30), approver: actor }).map((r) => ({ kind: "decline", ...r }));
          case "open":
            return fc.record({ draft: consentDraft(`L${i}`), actor }).map((r) => ({ kind: "open", ...r }));
          case "call":
            return fc
              .record({ id: fc.constant(`C${i}`), from: asker, to: consentTarget, topic: fc.constantFrom(...CONSENT_TOPICS), text: questionText })
              .map((call) => ({ kind: "call", call }));
          case "answer":
            return fc.record({ pick: fc.nat(30), junk: fc.string({ maxLength: 6 }) }).map((r) => ({ kind: "answer", ...r }));
          default:
            return fc.integer({ min: 0, max: 4 * HOUR }).map((ms) => ({ kind: "advance", ms }));
        }
      }),
    ),
  );
