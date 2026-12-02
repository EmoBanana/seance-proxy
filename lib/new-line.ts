import { costMillibits } from "@/core/bits";
import { hasSealedTopic } from "@/core/sealed";
import type { NewLineBody } from "./api";
import type { SealedConfigView } from "./types";

export const SEALED_MESSAGE = "This subject is sealed. No line can carry it.";
export const MAX_REASON = 200;
export const ANSWER_RE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
export const MIN_BITS = 1;
export const MAX_BITS = 24;

export interface Preset {
  id: string;
  label: string;
  answers: string[];
}
export const PRESETS: Preset[] = [
  { id: "yes-no", label: "Yes/No", answers: ["YES", "NO"] },
  { id: "yes-no-review", label: "Yes/No/Needs review", answers: ["YES", "NO", "NEEDS_REVIEW"] },
  { id: "track", label: "On track/At risk/Late", answers: ["ON_TRACK", "AT_RISK", "LATE"] },
  { id: "compliant", label: "Compliant/Not compliant/Needs review", answers: ["COMPLIANT", "NOT_COMPLIANT", "NEEDS_REVIEW"] },
];

export const TOPIC_SUGGESTIONS = ["budget", "vendor", "compliance", "security", "release_status", "pricing"];

export interface NewLineForm {
  from: string;
  to: string;
  topics: string[];
  answers: string[];
  bits: number;
  askFirst: boolean;
  reason: string;
}

export type FormMode = "open" | "request";
export const modeFor = (to: string, owns: readonly string[]): FormMode => (to && owns.includes(to) ? "open" : "request");

/** "needs review" → "NEEDS_REVIEW" while the user types a custom answer. */
export const normaliseAnswer = (s: string): string =>
  s
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_");

export interface Errors {
  from?: string;
  to?: string;
  topics?: string;
  answers?: string;
  reason?: string;
  bits?: string;
}

export function validateNewLine(f: NewLineForm, ctx: { owns: readonly string[]; sealed: SealedConfigView | undefined }): { errors: Errors; valid: boolean; mode: FormMode } {
  const mode = modeFor(f.to, ctx.owns);
  const errors: Errors = {};
  if (!f.from) errors.from = "Choose who is asking.";
  if (!f.to) errors.to = "Choose who answers.";
  else if (f.to === f.from) errors.to = "A line needs two different people.";
  if (f.topics.length < 1) errors.topics = "Add at least one topic.";
  else if (f.topics.length > 20) errors.topics = "At most 20 topics.";
  else if (f.topics.some((t) => t.length > 60)) errors.topics = "Each topic can be at most 60 characters.";
  else if (ctx.sealed && f.to && hasSealedTopic(f.topics, ctx.sealed, f.to)) errors.topics = SEALED_MESSAGE;
  const a = f.answers;
  if (a.length < 2) errors.answers = "Allowed answers need at least two values.";
  else if (a.length > 16) errors.answers = "At most 16 allowed answers.";
  else if (new Set(a).size !== a.length) errors.answers = "Allowed answers must be different from each other.";
  else if (a.some((x) => !ANSWER_RE.test(x))) errors.answers = "Use upper case words joined by underscores, like NEEDS_REVIEW.";
  if (!(f.bits >= MIN_BITS && f.bits <= MAX_BITS)) errors.bits = `Choose between ${MIN_BITS} and ${MAX_BITS} bits a week.`;
  if (mode === "request") {
    const r = f.reason.trim();
    if (!r) errors.reason = "Tell the owner why you need it.";
    else if (r.length > MAX_REASON) errors.reason = `At most ${MAX_REASON} characters.`;
  }
  return { errors, valid: Object.keys(errors).length === 0, mode };
}

/** "≈ 12 yes/no answers a week": bits ÷ the cost of one answer from this set. Empty when the answers are not valid yet. */
export function bitsHelper(bits: number, answers: readonly string[]): string {
  if (answers.length < 2 || answers.length > 16) return "";
  const cost = costMillibits(answers);
  const n = Math.floor((bits * 1000) / cost);
  return `≈ ${n} ${answers.length === 2 ? "yes/no " : ""}answer${n === 1 ? "" : "s"} a week`;
}

export function buildBody(f: NewLineForm, mode: FormMode): NewLineBody {
  return {
    from: f.from,
    to: f.to,
    topics: f.topics,
    allowedAnswers: f.answers,
    budgetBits: f.bits,
    askFirst: f.askFirst,
    ...(mode === "request" ? { reason: f.reason.trim() } : {}),
  };
}

/** What a request asked for, as the approval card edits it. */
export interface Terms {
  allowedAnswers: string[];
  budgetBits: number;
  askFirst: boolean;
}

export interface Tightening {
  ok: boolean;
  error?: string;
  /** Only the fields that differ from the request. */
  changes: Partial<Terms>;
}

/** The owner can only tighten: fewer answers (never below two), fewer bits, ask-first on (never off if it was on). */
export function tightenOnly(requested: Terms, edited: Terms): Tightening {
  const changes: Partial<Terms> = {};
  const kept = edited.allowedAnswers.filter((a) => requested.allowedAnswers.includes(a));
  if (kept.length !== edited.allowedAnswers.length) return { ok: false, error: "You can only remove answers, not add new ones.", changes };
  if (kept.length < 2) return { ok: false, error: "Keep at least two allowed answers.", changes };
  if (kept.length !== requested.allowedAnswers.length) changes.allowedAnswers = requested.allowedAnswers.filter((a) => kept.includes(a));
  if (edited.budgetBits > requested.budgetBits) return { ok: false, error: "You can lower the bits, not raise them.", changes };
  if (edited.budgetBits < 0) return { ok: false, error: "Bits cannot be negative.", changes };
  if (edited.budgetBits !== requested.budgetBits) changes.budgetBits = edited.budgetBits;
  if (requested.askFirst && !edited.askFirst) return { ok: false, error: "Ask before answering can be turned on, not off.", changes };
  if (edited.askFirst !== requested.askFirst) changes.askFirst = edited.askFirst;
  return { ok: true, changes };
}

/** Plain-language text for a rejection from the server. A sealed topic gets the same message as the client check. */
export function serverMessage(code: string, message: string): { field?: keyof Errors; text: string } {
  if (code === "SEALED_TOPIC") return { field: "topics", text: SEALED_MESSAGE };
  if (code === "NOT_OWNER") return { text: "Only the owner of that line can do this." };
  if (code === "NOT_TIGHTENING") return { text: "An owner can only tighten a line: fewer answers, fewer bits, or ask first on." };
  if (code === "LINE_EXISTS") return { text: "That line already exists." };
  if (code === "NOT_REQUESTER") return { text: "You can only request a line for yourself." };
  return { text: message };
}

export const DEFAULT_FORM: NewLineForm = { from: "", to: "", topics: [], answers: ["YES", "NO"], bits: 12, askFirst: false, reason: "" };
