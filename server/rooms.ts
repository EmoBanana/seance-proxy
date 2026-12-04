import { randomBytes } from "node:crypto";
import { createApp, getApp, type App } from "./app";
import { loadConfig, systemClock, type Clock, type Config } from "./env";
import { selectProvider } from "./llm/provider";
import { createQuota, type Quota } from "./llm/quota";
import type { Provider } from "./llm/types";
import type { Backend } from "./store";
import type { FileObserver } from "./vault/policy";

/**
 * Sandbox rooms: every visitor gets a private, freshly seeded exchange, picked by the `seance_room` cookie. All rooms
 * share one model provider and one quota, so the per-IP and per-day limits hold across rooms and a new cookie never
 * unlocks more model calls. Local mode has no rooms: one app, no cookie.
 */

export const ROOM_COOKIE = "seance_room";
export const ROOM_CAP = 50;
export const ROOM_IDLE_MS = 60 * 60 * 1000;
export const ROOM_COOKIE_MAX_AGE_S = 12 * 60 * 60;

/** 128 random bits in base64url: 22 characters. */
const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
export const newRoomId = (): string => randomBytes(16).toString("base64url");

export interface Rooms {
  /** The room for `id`, or a fresh room under a new id when `id` is missing or unknown. Marks the room as used. */
  get(id: string | undefined): Promise<{ id: string; app: App; created: boolean }>;
  /** An existing room, without creating one or marking it used. */
  peek(id: string | undefined): Promise<App> | undefined;
  has(id: string): boolean;
  size(): number;
  /** Room ids from least to most recently used. */
  ids(): string[];
  closeAll(): void;
}

interface Entry {
  app: Promise<App>;
  last: number;
}

export function createRooms(o: { create: () => Promise<App>; cap?: number; idleMs?: number; now?: () => number; newId?: () => string }): Rooms {
  const cap = o.cap ?? ROOM_CAP;
  const idleMs = o.idleMs ?? ROOM_IDLE_MS;
  const now = o.now ?? Date.now;
  const newId = o.newId ?? newRoomId;
  // A Map keeps insertion order, and a used room is re-inserted, so the first key is always the least recently used.
  const map = new Map<string, Entry>();

  const drop = (id: string) => {
    const e = map.get(id);
    if (!e) return;
    map.delete(id);
    e.app.then(
      (a) => a.close(),
      () => undefined,
    );
  };
  const sweep = (t: number) => {
    for (const [id, e] of [...map]) if (t - e.last >= idleMs) drop(id);
  };

  return {
    async get(id) {
      const t = now();
      sweep(t);
      const known = id && ROOM_ID.test(id) ? map.get(id) : undefined;
      if (id && known) {
        map.delete(id);
        map.set(id, { app: known.app, last: t });
        return { id, app: await known.app, created: false };
      }
      let fresh = newId();
      while (map.has(fresh)) fresh = newId();
      const entry: Entry = { app: o.create(), last: t };
      map.set(fresh, entry);
      // A room that failed to start must not stay in the map.
      entry.app.catch(() => {
        if (map.get(fresh) === entry) map.delete(fresh);
      });
      while (map.size > cap) {
        const oldest = map.keys().next().value as string;
        drop(oldest);
      }
      return { id: fresh, app: await entry.app, created: true };
    },
    peek(id) {
      if (!id || !ROOM_ID.test(id)) return undefined;
      const e = map.get(id);
      if (!e || now() - e.last >= idleMs) return undefined;
      return e.app;
    },
    has: (id) => map.has(id),
    size: () => map.size,
    ids: () => [...map.keys()],
    closeAll() {
      for (const id of [...map.keys()]) drop(id);
    },
  };
}

export interface SandboxDeps {
  config: Config;
  /** `undefined` selects from the config once; `null` means rules only. Shared by every room. */
  provider?: Provider | null;
  /** Shared by every room. Defaults to one quota on the system clock. */
  quota?: Quota;
  /** The base clock for every room (each room keeps its own demo offset on top). */
  base?: Clock;
  /** The clock for room idle times. Defaults to `base`. */
  now?: () => number;
  backend?: () => Backend;
  observer?: FileObserver;
  cap?: number;
  idleMs?: number;
  newId?: () => string;
}

export interface Sandbox {
  rooms: Rooms;
  quota: Quota;
  /** One app outside the rooms, for `/api/health` from a visitor with no room. Never handed a mutating request. */
  lobby(): Promise<App>;
}

export function createSandbox(deps: SandboxDeps): Sandbox {
  const { config } = deps;
  const base = deps.base ?? systemClock();
  const quota = deps.quota ?? createQuota({ perIpPer10Min: config.perIpPer10Min, perDay: config.perDay, clock: base });
  let provider: Promise<Provider | null> | undefined;
  const sharedProvider = (): Promise<Provider | null> => {
    if (deps.provider !== undefined) return Promise.resolve(deps.provider);
    if (!provider) {
      const p = selectProvider(config).then((x) => x ?? null);
      provider = p;
      p.catch(() => {
        if (provider === p) provider = undefined;
      });
    }
    return provider;
  };
  const create = async (): Promise<App> =>
    createApp({ config, base, provider: await sharedProvider(), quota, ...(deps.observer ? { observer: deps.observer } : {}), ...(deps.backend ? { backend: deps.backend() } : {}) });
  const rooms = createRooms({ create, ...(deps.cap !== undefined ? { cap: deps.cap } : {}), ...(deps.idleMs !== undefined ? { idleMs: deps.idleMs } : {}), now: deps.now ?? (() => base.now()), ...(deps.newId ? { newId: deps.newId } : {}) });
  let lobby: Promise<App> | undefined;
  return {
    rooms,
    quota,
    lobby() {
      if (!lobby) {
        const p = create();
        lobby = p;
        p.catch(() => {
          if (lobby === p) lobby = undefined;
        });
      }
      return lobby;
    },
  };
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

const isHttps = (req: Request): boolean => {
  const fwd = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (fwd) return fwd === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
};

export function roomCookie(id: string, req: Request): string {
  return `${ROOM_COOKIE}=${id}; Path=/; Max-Age=${ROOM_COOKIE_MAX_AGE_S}; HttpOnly; SameSite=Lax${isHttps(req) ? "; Secure" : ""}`;
}

/** Where a request's app comes from: the visitor's room in sandbox mode, the one app in local mode. */
export interface AppSource {
  /** With `create: false`, a visitor without a room is answered by a shared app and gets no room or cookie. */
  resolve(req: Request, opts: { create: boolean }): Promise<{ app: App; setCookie?: string }>;
}

export function roomSource(sandbox: Sandbox): AppSource {
  return {
    async resolve(req, { create }) {
      const id = readCookie(req, ROOM_COOKIE);
      if (!create) return { app: await (sandbox.rooms.peek(id) ?? sandbox.lobby()) };
      const room = await sandbox.rooms.get(id);
      return { app: room.app, ...(room.created ? { setCookie: roomCookie(room.id, req) } : {}) };
    },
  };
}

export function singleSource(get: () => Promise<App>): AppSource {
  return { resolve: async () => ({ app: await get() }) };
}

const KEY = "__seanceSource";

/** The source for the route handlers, picked once per server instance from MODE. */
export function getSource(): AppSource {
  const g = globalThis as unknown as Record<string, AppSource | undefined>;
  if (!g[KEY]) {
    const config = loadConfig();
    g[KEY] = config.mode === "sandbox" ? roomSource(createSandbox({ config })) : singleSource(getApp);
  }
  return g[KEY] as AppSource;
}
