import fc from "fast-check";
import type { Call, Jack, LineDraft } from "../types";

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
      { maxLength: opts.maxLength ?? 40 },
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
