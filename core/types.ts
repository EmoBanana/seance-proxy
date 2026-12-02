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
}

export type LineStatus = "OPEN" | "DEAD" | "POSSESSED" | "CLOSED";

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
}

export interface Call {
  id: string;
  from: JackId;
  to: JackId;
  topic: string;
  text: string;
}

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

export interface State {
  jacks: Record<JackId, Jack>;
  lines: Record<string, Line>;
  calls: Record<string, CallRecord>;
  chain: Ticket[];
}

export const emptyState = (): State => ({ jacks: {}, lines: {}, calls: {}, chain: [] });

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
}
