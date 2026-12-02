import type { CallResult, Jack, LineView } from "@/lib/types";

export const JACKS: Jack[] = [
  { id: "@wenn", name: "Wenn", kind: "person", answeredBy: "familiar", tags: [] },
  { id: "@ana", name: "Ana", kind: "person", answeredBy: "none", tags: [] },
  { id: "@ben", name: "Ben", kind: "person", answeredBy: "none", tags: [] },
  { id: "@finops", name: "FinOps", kind: "team", answeredBy: "vault", tags: ["@finops", "@finance"] },
  { id: "@secops", name: "SecOps", kind: "team", answeredBy: "vault", tags: ["@secops", "@security"] },
  { id: "@devops", name: "DevOps", kind: "team", answeredBy: "vault", tags: ["@devops", "@infra"] },
];

export function line(over: Partial<LineView> = {}): LineView {
  return {
    id: "line-1",
    from: "@ana",
    to: "@finops",
    topics: ["budget"],
    allowedAnswers: ["YES", "NO"],
    budgetMillibits: 4000,
    windowStart: 0,
    windowDays: 7,
    spentMillibits: 0,
    askFirst: false,
    status: "OPEN",
    bitsLeftMillibits: 4000,
    bitsLeft: "4.00",
    budgetBits: "4.00",
    ...over,
  } as LineView;
}

export function result(over: Partial<CallResult> = {}): CallResult {
  return {
    id: "c1",
    ref: "web:r:@finops",
    source: "web",
    from: "@ben",
    to: "@finops",
    text: "@finops is the Q4 tools budget above RM50k?",
    decision: "DELIVERED",
    status: "ANSWERED",
    value: "NO",
    chargedMillibits: 1000,
    bits: "1.00",
    createdAt: 1,
    updatedAt: 1,
    ...over,
  } as CallResult;
}
