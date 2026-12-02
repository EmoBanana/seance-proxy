import type { Template } from "../vault/policy";

/** The parameter fields the parser can fill; each template uses the ones it declares. */
export interface Params {
  category?: string;
  amount?: number;
  comparison?: "at_least" | "above" | "below";
  vendor?: string;
  users?: number;
  region?: string;
  sla?: string;
}

/** A parser result before it becomes a `ParsedQuestion`. */
export interface RawParse {
  /** One of the line's topics, or OFF_TOPIC. */
  topic: string;
  /** An offered template id, DOCUMENTS or NONE. */
  questionId: string;
  params: Params;
  /** A sealed subject name, or NONE. */
  sealedSubject: string;
  /** For rules: what a quote question was missing. */
  missing?: string[];
}

export interface ParseContext {
  topics: string[];
  offered: Template[];
  /** Whether a document reader could answer anything (the policy lists modelReads, or there is no policy). */
  hasDocuments: boolean;
}

export const OFF_TOPIC = "OFF_TOPIC";
export const NONE = "NONE";
export const DOCUMENTS = "DOCUMENTS";

/** Values that can fill a template parameter, as plain strings. */
export function choicesOf(spec: unknown): string[] | undefined {
  return Array.isArray(spec) ? (spec as string[]) : undefined;
}
