import { z } from "zod";

/** Time is always milliseconds since the epoch, passed in by the caller. */
export const DAY_MS = 86_400_000;
export const WINDOW_DAYS = 7;
export const WINDOW_MS = WINDOW_DAYS * DAY_MS;

export type JackId = string; // "@wenn"

export interface Jack {
  id: JackId;
  name: string;
  kind: "person" | "team";
  /** Who may approve lines into this jack (always including the jack itself). */
  owners?: JackId[];
}

export type LineStatus = "REQUESTED" | "OPEN" | "DEAD" | "POSSESSED" | "CLOSED";

export interface Line {
  id: string;
  from: JackId;
  to: JackId;
  topics: string[];
  allowedAnswers: string[];
  budgetMillibits: number;
  windowStart: number;
  windowDays: 7;
  spentMillibits: number;
  askFirst: boolean;
  status: LineStatus;
  expiresAt?: number;
  requestedBy?: JackId;
  /** Why the asker wants the line; at most 200 characters, shown to the owner. */
  reason?: string;
  approvedBy?: JackId;
  approvedAt?: number;
}

export const MAX_REASON_LENGTH = 200;

/** A whole-ringgit value the owner declares. Valid when hi - lo + 1 >= floor > 0. */
export interface Secret {
  key: string;
  owner: JackId;
  label: string;
  lo: number;
  hi: number;
  floor: number;
}

export function isValidSecret(s: Secret): boolean {
  return (
    Number.isInteger(s.lo) &&
    Number.isInteger(s.hi) &&
    Number.isInteger(s.floor) &&
    s.floor > 0 &&
    s.hi - s.lo + 1 >= s.floor
  );
}

export const secretSchema = z
  .object({
    key: z.string().min(1),
    owner: z.string().min(1),
    label: z.string(),
    lo: z.number().int(),
    hi: z.number().int(),
    floor: z.number().int(),
  })
  .refine((s) => isValidSecret(s), "need hi - lo + 1 >= floor > 0");

/** Every whole-ringgit value anyone could still believe, given all answers delivered on all lines. */
export interface Knowledge {
  key: string;
  lo: number;
  hi: number;
  version: string;
}

/** Made by the server's parser; the engine only consumes it. */
export type ParsedQuestion =
  | {
      kind: "threshold";
      questionId: string;
      secretKey: string;
      /** The question is "is the value >= x?" */
      x: number;
      /** Flips the reply, for "below x" questions. */
      negate: boolean;
      version: string;
      yes: string;
      no: string;
      cacheKey: string;
    }
  | { kind: "computed"; questionId: string; cacheKey: string }
  | { kind: "documents"; cacheKey: string }
  | { kind: "none" }
  | { kind: "sealed" };

export interface Call {
  id: string;
  from: JackId;
  to: JackId;
  topic: string;
  text: string;
  parsed?: ParsedQuestion;
}

export interface Evidence {
  file: string;
  locator: string;
  sha256: string;
}

export type TicketReason = "FLOOR" | "PROBE";

export interface Answer {
  callId: string;
  value: string;
}

export interface Ticket {
  seq: number;
  type: string;
  payload: unknown;
  at: number;
  prev: string;
  hash: string;
  /** Copied from payload.evidence so it can be stripped for viewers; covered by the hash through payload. */
  evidence?: Evidence[];
  /** Copied from payload.reasons. */
  reasons?: TicketReason[];
}

export type Decision =
  | "CONNECT"
  | "NO_LINE"
  | "TOPIC_BLOCKED"
  | "CLOSED"
  | "DEAD_LINE"
  | "POSSESSED"
  | "REJECTED_VALUE"
  | "DELIVERED"
  | "DUPLICATE"
  | "PENDING_APPROVAL"
  | "NOT_ANSWERING"
  | "SEALED"
  | "LINE_PENDING"
  | "NOT_ANSWERABLE"
  | "REFUSED_FLOOR"
  | "ALREADY_KNOWN"
  | "REPEAT"
  | "RESEALED";

/** What the engine remembers about a call it has routed. */
export interface CallRecord {
  call: Call;
  lineId: string;
  at: number;
  /** CONNECTED: waiting for an answer. ANSWERED: final. REFUSED: stopped after counting (probe, floor). */
  status: "CONNECTED" | "ANSWERED" | "REFUSED";
  /** Value delivered, once answered. */
  value?: string;
  /** Whether the call counts towards the probe detector. */
  counted: boolean;
}

/** Per line: answers by cache key, valid for one budget window. */
export interface LineCache {
  windowStart: number;
  entries: Record<string, string>;
}

export interface SealedConfig {
  everyone: string[];
  byJack: Record<JackId, string[]>;
}

export interface State {
  jacks: Record<JackId, Jack>;
  lines: Record<string, Line>;
  calls: Record<string, CallRecord>;
  chain: Ticket[];
  secrets: Record<string, Secret>;
  knowledge: Record<string, Knowledge>;
  cache: Record<string, LineCache>;
  sealed: SealedConfig;
}

export const emptyState = (): State => ({
  jacks: {},
  lines: {},
  calls: {},
  chain: [],
  secrets: {},
  knowledge: {},
  cache: {},
  sealed: { everyone: [], byJack: {} },
});

/** 2 to 16 unique UPPER_SNAKE values; digits allowed (QUOTE_RM12K). */
export const ALLOWED_ANSWER_PATTERN = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;

export const allowedAnswersSchema = z
  .array(z.string().regex(ALLOWED_ANSWER_PATTERN))
  .min(2)
  .max(16)
  .refine((a) => new Set(a).size === a.length, "allowed answers must be unique");

/** What a caller supplies to open or request a line; the engine fills in the rest. */
export interface LineDraft {
  id: string;
  from: JackId;
  to: JackId;
  topics: string[];
  allowedAnswers: string[];
  budgetMillibits: number;
  askFirst?: boolean;
  expiresAt?: number;
  reason?: string;
}
