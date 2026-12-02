import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Config } from "./env";
import { redact, log } from "./log";
import { secretsOf } from "./env";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Parses a JSON body with zod. Invalid input is a 400 that names the fields, never the values. */
export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    throw new HttpError(400, "INVALID_JSON");
  }
  return check(schema, raw);
}

export function check<T>(schema: z.ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields = r.error.issues.map((i) => i.path.join(".") || "(body)").join(", ");
    throw new HttpError(400, "INVALID_INPUT", `Invalid input: ${fields}`);
  }
  return r.data;
}

export function readQuery<T>(req: Request, schema: z.ZodType<T>): T {
  const url = new URL(req.url);
  const raw: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    raw[k] = v;
  });
  return check(schema, raw);
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  if (x.length !== y.length) {
    timingSafeEqual(x, x);
    return false;
  }
  return timingSafeEqual(x, y);
}

export function bearerOf(req: Request): string | undefined {
  const h = req.headers.get("authorization");
  const m = h ? /^Bearer\s+(.+)$/i.exec(h.trim()) : null;
  return m?.[1];
}

const VIEWER = /^(admin|@[A-Za-z0-9_-]{1,40})$/;

/** The "Viewing as" stand-in for sign-in. Default `admin` in local mode and `@ana` in sandbox. */
export function viewerOf(req: Request, config: Config): string {
  const raw = req.headers.get("x-seance-viewer")?.trim();
  const viewer = raw ? raw : config.mode === "local" ? "admin" : "@ana";
  if (!VIEWER.test(viewer)) throw new HttpError(400, "INVALID_VIEWER");
  if (viewer === "admin" && config.mode === "sandbox") throw new HttpError(403, "ADMIN_NOT_AVAILABLE_IN_SANDBOX");
  return viewer;
}

export function clientIp(req: Request): string {
  const f = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return f || req.headers.get("x-real-ip") || "local";
}

/** Runs a handler and maps every failure to a JSON error with no secrets or vault content in it. */
export async function respond(config: Config, route: string, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code, message: redact(e.message, secretsOf(config)) }, e.status);
    log({ event: "route_error", route, code: e instanceof Error ? e.name : "Error" });
    return json({ error: "INTERNAL", message: "Something went wrong." }, 500);
  }
}
