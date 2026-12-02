import type { Clock } from "../env";
import type { CompleteRequest, CompleteResult, Provider } from "../llm/types";
import type { FileAccess } from "../vault/policy";

/** A clock the test controls, with predictable IDs. */
export function fakeClock(start = Date.UTC(2026, 11, 2, 9, 0, 0)): Clock & { advance(ms: number): void; set(ms: number): void } {
  let t = start;
  let n = 0;
  return {
    now: () => t,
    newId: () => `id${++n}`,
    advance: (ms) => {
      t += ms;
    },
    set: (ms) => {
      t = ms;
    },
  };
}

export interface RecordedCall {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
}

/**
 * A scripted provider: records every prompt it receives. `reply` gets the request and returns the raw JSON a model
 * would return (it is still validated with the request's zod schema, like a real reply).
 */
export class FakeProvider implements Provider {
  readonly calls: RecordedCall[] = [];
  constructor(
    readonly name: "ollama" | "gemini" = "ollama",
    private readonly reply: (call: RecordedCall) => unknown = () => ({}),
    private readonly model = "fake-model",
  ) {}

  async complete<T>(req: CompleteRequest<T>): Promise<CompleteResult<T>> {
    const call = { system: req.system, prompt: req.prompt, schema: req.schema };
    this.calls.push(call);
    const raw = await this.reply(call);
    return { json: req.check.parse(raw), model: this.model };
  }

  get allText(): string {
    return this.calls.map((c) => `${c.system}\n${c.prompt}\n${JSON.stringify(c.schema)}`).join("\n----\n");
  }
}

/** Collects every vault file access (reads, hashes, listings) so tests can say what was opened. */
export class SpyFiles {
  readonly accesses: FileAccess[] = [];
  readonly observer = (a: FileAccess): void => {
    this.accesses.push(a);
  };
  reads(): string[] {
    return this.accesses.filter((a) => a.op === "read").map((a) => a.file);
  }
  hashes(): string[] {
    return this.accesses.filter((a) => a.op === "hash").map((a) => a.file);
  }
  opened(): string[] {
    return this.accesses.filter((a) => a.op !== "list").map((a) => a.file);
  }
  clear(): void {
    this.accesses.length = 0;
  }
}
