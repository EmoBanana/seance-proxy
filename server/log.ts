/** Structured logging with an allow-list: only these fields are ever written. Nothing else gets through. */
const ALLOWED = new Set(["event", "callId", "decision", "agent", "bits", "status", "mode", "provider", "code", "route"]);

export type LogFields = Record<string, string | number | boolean | undefined>;

export function safeFields(fields: LogFields): LogFields {
  const out: LogFields = {};
  for (const [k, v] of Object.entries(fields)) {
    if (ALLOWED.has(k) && v !== undefined) out[k] = typeof v === "string" ? v.slice(0, 120) : v;
  }
  return out;
}

export type LogSink = (line: string) => void;
let sink: LogSink = (line) => {
  if (!process.env.VITEST) console.log(line);
};

export function setLogSink(next: LogSink): () => void {
  const prev = sink;
  sink = next;
  return () => {
    sink = prev;
  };
}

export function log(fields: LogFields): void {
  sink(JSON.stringify(safeFields(fields)));
}

/** Replaces every secret value in `text` and caps the length. */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const s of secrets) if (s.length >= 4) out = out.split(s).join("[redacted]");
  return out.length > 200 ? `${out.slice(0, 200)}…` : out;
}
