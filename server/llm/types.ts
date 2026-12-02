import type { z } from "zod";

export type JsonSchema = Record<string, unknown>;

export interface CompleteRequest<T> {
  system: string;
  prompt: string;
  schema: JsonSchema;
  /** Every reply is validated with this before use. */
  check: z.ZodType<T>;
}

export interface CompleteResult<T> {
  json: T;
  /** The model that answered, e.g. "gemma4:26b". */
  model: string;
}

/** `complete(system, prompt, jsonSchema) -> { json, model }`, used by the parser, the document reader and the juror. */
export interface Provider {
  readonly name: "ollama" | "gemini" | "rules";
  complete<T>(req: CompleteRequest<T>): Promise<CompleteResult<T>>;
  /** Whether the backend answers at all; only the local one can say. */
  ping?(): Promise<boolean>;
}

/** What the agents call: wraps the provider with quota and failure handling. */
export type LlmOutcome<T> =
  | { ok: true; json: T; model: string }
  | { ok: false; reason: "NO_PROVIDER" | "FAILED" | "QUOTA" };

export interface Llm {
  readonly provider: Provider["name"];
  complete<T>(req: CompleteRequest<T>, ctx?: { ip?: string }): Promise<LlmOutcome<T>>;
  /** For /api/health. */
  status(): { lastModel?: string; lastError?: string; lastOk?: boolean };
  ping(): Promise<boolean | null>;
}
