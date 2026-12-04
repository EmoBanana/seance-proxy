import type { Limits } from "./api.js";

/** What a Code Mode run returns: the script's result and logs, or one plain error message. */
export type RunOutput = { result: unknown; logs: string[] } | { error: string };

export type Stop = "cpu" | "wall" | "memory" | "stack" | "crash";

export const TRUNCATED = "…[truncated]";

export const STOPPED: Record<Stop, (l: Limits) => string> = {
  cpu: (l) => `Stopped: the script used more than ${l.cpuMs / 1000} s of interpreter time.`,
  wall: (l) => `Stopped: the script ran for more than ${l.wallMs / 1000} s.`,
  memory: (l) => `Stopped: the script used more than ${l.memoryBytes / 1024 / 1024} MB of memory.`,
  stack: () => "Stopped: the script went too deep (stack overflow).",
  crash: () => "Stopped: the script crashed the sandbox.",
};

export const NOT_A_FUNCTION = "code must be an async arrow function, like async () => { ... }.";
export const ringLimit = (l: Limits) => `Ring limit reached: at most ${l.maxRings} rings per script.`;
export const callLimit = (l: Limits) => `Call limit reached: at most ${l.maxOtherCalls} whoCanIRing and requestLine calls per script.`;

export const utf8 = (s: string): number => Buffer.byteLength(s, "utf8");

/** The longest prefix of `s` that fits in `bytes` UTF-8 bytes. */
export function cutBytes(s: string, bytes: number): string {
  if (utf8(s) <= bytes) return s;
  let used = 0;
  let out = "";
  for (const ch of s) {
    const b = utf8(ch);
    if (used + b > bytes) break;
    used += b;
    out += ch;
  }
  return out;
}
