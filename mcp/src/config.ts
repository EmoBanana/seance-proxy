import { z } from "zod";

export const DEFAULT_URL = "https://seance-proxy.vercel.app";
export const JACK = /^@[A-Za-z0-9_-]{1,40}$/;

export type Mode = "code" | "tools";

export interface Config {
  /** The exchange to call, without a trailing slash. */
  url: string;
  /** Who places the calls (sent as `x-seance-viewer`). */
  caller: string;
  mode: Mode;
}

const schema = z.object({
  SEANCE_URL: z
    .string()
    .trim()
    .default(DEFAULT_URL)
    .refine((u) => {
      try {
        const p = new URL(u);
        return (p.protocol === "https:" || p.protocol === "http:") && !p.username && !p.password;
      } catch {
        return false;
      }
    }, "SEANCE_URL must be an http(s) URL without credentials"),
  SEANCE_CALLER: z.string().trim().default("@ana").pipe(z.string().regex(JACK, "SEANCE_CALLER must be a jack like @ana")),
  SEANCE_MCP_MODE: z.enum(["code", "tools"], { message: "SEANCE_MCP_MODE must be code or tools" }).default("code"),
});

/** Reads the three variables. Empty values count as unset. Throws with a plain message on a bad value. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const pick = (k: string) => (env[k]?.trim() ? env[k] : undefined);
  const r = schema.safeParse({ SEANCE_URL: pick("SEANCE_URL"), SEANCE_CALLER: pick("SEANCE_CALLER"), SEANCE_MCP_MODE: pick("SEANCE_MCP_MODE") });
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join("; "));
  return { url: r.data.SEANCE_URL.replace(/\/+$/, ""), caller: r.data.SEANCE_CALLER, mode: r.data.SEANCE_MCP_MODE };
}
