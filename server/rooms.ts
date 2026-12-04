import { randomBytes } from "node:crypto";
import { createApp, getApp, type App } from "./app";
import { loadConfig, systemClock, type Clock, type Config } from "./env";
import { selectProvider } from "./llm/provider";
import { createQuota, type Quota } from "./llm/quota";
import type { Provider } from "./llm/types";
import { log } from "./log";
import { noRoomCache, parseRev, parseSnapshot, ROOM_CACHE_TTL_S, ROOM_REV_CHECK_MS, roomCacheFromEnv, roomKey, roomRevKey, type RoomCache, type RoomSnapshot } from "./room-cache";
import { MemoryBackend, type Backend } from "./store";
import type { FileObserver } from "./vault/policy";

/**
 * Sandbox rooms: every visitor gets a private, freshly seeded exchange, picked by the `seance_room` cookie. All rooms
 * share one model provider and one quota, so the per-IP and per-day limits hold across rooms and a new cookie never
 * unlocks more model calls. Local mode has no rooms: one app, no cookie.
 *
 * With a shared room cache (Vercel's Runtime Cache), every change to a room is also written there as a snapshot, so the
 * room survives whichever instance answers its next request. See `server/room-cache.ts`.
 *
 * Cache reads are budgeted (spec 18): a request first reads the room's small rev key and reads the snapshot only when
 * the cached rev is newer than this instance's room, or the room is not in memory. A poll (GET or HEAD) on a room this
 * instance checked within the last 5 seconds makes no cache call at all; mutations always check.
 */

export const ROOM_COOKIE = "seance_room";
export const ROOM_CAP = 50;
export const ROOM_IDLE_MS = 60 * 60 * 1000;
export const ROOM_COOKIE_MAX_AGE_S = 12 * 60 * 60;

/** 128 random bits in base64url: 22 characters. */
const ROOM_ID = /^[A-Za-z0-9_-]{22}$/;
export const newRoomId = (): string => randomBytes(16).toString("base64url");

export interface Rooms {
  /**
   * The room for `id`, or a fresh room under a new id when `id` is missing or unknown. Marks the room as used. With a
   * shared cache, a room this instance does not know, or knows at an older `rev`, is rebuilt from the cached snapshot.
   * `read: true` (GET and HEAD) lets a room checked within the last 5 seconds skip the cache; without it, the request
   * counts as a mutation and always reads the rev.
   */
  get(id: string | undefined, opts?: { read?: boolean }): Promise<{ id: string; app: App; created: boolean }>;
  /** Writes the room's snapshot to the shared cache when it changed since the last write. Never throws. */
  commit(id: string, app: App): Promise<void>;
  /** An existing room, without creating one or marking it used. */
  peek(id: string | undefined): Promise<App> | undefined;
  has(id: string): boolean;
  size(): number;
  /** Room ids from least to most recently used. */
  ids(): string[];
  closeAll(): void;
}

/** How rooms are kept in the shared cache. Without it, rooms live only in this instance's memory. */
export interface RoomPersistence {
  cache: RoomCache;
  /** The room's current rev, or `undefined` for a room that cannot be kept in the cache. */
  rev(app: App): number | undefined;
  snapshot(app: App): RoomSnapshot | undefined;
  restore(s: RoomSnapshot): Promise<App>;
}

interface Entry {
  app: Promise<App>;
  last: number;
  /** The rev this instance knows is in the cache: -1 until the room is first written. */
  written: number;
  /** When this instance last learned the cache's rev for the room (a rev read, a restore, a write). */
  checked: number;
}

export function createRooms(o: { create: () => Promise<App>; cap?: number; idleMs?: number; now?: () => number; newId?: () => string; persist?: RoomPersistence }): Rooms {
  const cap = o.cap ?? ROOM_CAP;
  const idleMs = o.idleMs ?? ROOM_IDLE_MS;
  const now = o.now ?? Date.now;
  const newId = o.newId ?? newRoomId;
  const persist = o.persist && o.persist.cache !== noRoomCache ? o.persist : undefined;
  // A Map keeps insertion order, and a used room is re-inserted, so the first key is always the least recently used.
  const map = new Map<string, Entry>();
  // One chain of cache writes per room id, so an older snapshot never lands after a newer one.
  const chains = new Map<string, Promise<void>>();
  // The app each settled entry resolved to, so a commit can tell whether its room was replaced meanwhile.
  const resolved = new WeakMap<Entry, App>();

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
  const track = (id: string, entry: Entry) => {
    entry.app.then(
      (a) => resolved.set(entry, a),
      () => {
        // A room that failed to start must not stay in the map.
        if (map.get(id) === entry) map.delete(id);
      },
    );
  };
  const capMap = () => {
    while (map.size > cap) {
      const oldest = map.keys().next().value as string;
      drop(oldest);
    }
  };

  async function fresh(t: number): Promise<{ id: string; app: App; created: boolean }> {
    let id = newId();
    while (map.has(id)) id = newId();
    const entry: Entry = { app: o.create(), last: t, written: -1, checked: -Infinity };
    map.set(id, entry);
    track(id, entry);
    capMap();
    return { id, app: await entry.app, created: true };
  }

  async function readSnapshot(p: RoomPersistence, id: string): Promise<RoomSnapshot | undefined> {
    let raw: unknown;
    try {
      raw = await p.cache.get(roomKey(id));
    } catch (e) {
      log({ event: "room_cache_error", code: "get", status: e instanceof Error ? e.name : "Error" });
      return undefined;
    }
    if (raw === undefined || raw === null) return undefined;
    const s = parseSnapshot(raw);
    if (!s) log({ event: "room_cache_error", code: "invalid" });
    return s;
  }

  /** The cached rev. `ok` is false on a cache error, which counts as a miss but is not a check. */
  async function readRev(p: RoomPersistence, id: string): Promise<{ rev: number | undefined; ok: boolean }> {
    let raw: unknown;
    try {
      raw = await p.cache.get(roomRevKey(id));
    } catch (e) {
      log({ event: "room_cache_error", code: "get", status: e instanceof Error ? e.name : "Error" });
      return { rev: undefined, ok: false };
    }
    if (raw === undefined || raw === null) return { rev: undefined, ok: true };
    const rev = parseRev(raw);
    if (rev === undefined) log({ event: "room_cache_error", code: "invalid" });
    return { rev, ok: true };
  }

  /** The entry's app, or `undefined` when it failed to start. */
  const settle = async (e: Entry): Promise<App | undefined> => {
    try {
      return await e.app;
    } catch {
      return undefined;
    }
  };
  const touch = (id: string, e: Entry, t: number) => {
    map.delete(id);
    map.set(id, e);
    e.last = t;
  };

  async function getPersisted(p: RoomPersistence, id: string | undefined, t: number, read: boolean): Promise<{ id: string; app: App; created: boolean }> {
    if (!id || !ROOM_ID.test(id)) return fresh(t);
    // A poll on a room checked a moment ago: no cache call. Another instance's change shows within 5 seconds.
    if (read) {
      const known = map.get(id);
      if (known && t - known.checked < ROOM_REV_CHECK_MS) {
        const app = await settle(known);
        if (app && map.get(id) === known) {
          touch(id, known, t);
          return { id, app, created: false };
        }
      }
    }
    const cached = await readRev(p, id);
    {
      const known = map.get(id);
      const app = known ? await settle(known) : undefined;
      if (known && app && map.get(id) === known) {
        const rev = p.rev(app);
        if (cached.rev === undefined || (rev !== undefined && rev >= cached.rev)) {
          touch(id, known, t);
          if (cached.ok) known.checked = t;
          // The cache lost the room (evicted, expired, failing): the next commit puts it back.
          if (cached.rev === undefined) known.written = -1;
          return { id, app, created: false };
        }
      }
    }
    // The room is not in memory, or the cache has a newer rev: read the snapshot.
    const snap = await readSnapshot(p, id);
    // Another request may have changed the map while the cache answered; settle on what is there now.
    for (let tries = 0; tries < 3; tries++) {
      const known = map.get(id);
      if (known) {
        const app = await settle(known);
        if (map.get(id) !== known) continue;
        const rev = app ? p.rev(app) : undefined;
        if (app && (!snap || (rev !== undefined && rev >= snap.rev))) {
          touch(id, known, t);
          if (cached.ok) known.checked = t;
          if (!snap) known.written = -1;
          return { id, app, created: false };
        }
      }
      if (!snap) break;
      if (known) drop(id);
      const entry: Entry = { app: p.restore(snap), last: t, written: snap.rev, checked: t };
      map.set(id, entry);
      track(id, entry);
      capMap();
      try {
        return { id, app: await entry.app, created: false };
      } catch {
        log({ event: "room_cache_error", code: "restore" });
        break;
      }
    }
    return fresh(t);
  }

  return {
    async get(id, opts) {
      const t = now();
      sweep(t);
      if (persist) return getPersisted(persist, id, t, opts?.read === true);
      const known = id && ROOM_ID.test(id) ? map.get(id) : undefined;
      if (id && known) {
        map.delete(id);
        map.set(id, { app: known.app, last: t, written: known.written, checked: known.checked });
        return { id, app: await known.app, created: false };
      }
      return fresh(t);
    },
    commit(id, app) {
      const p = persist;
      if (!p) return Promise.resolve();
      const run = async () => {
        const e = map.get(id);
        // The room was dropped or replaced by a newer snapshot: this app's changes are no longer the room.
        if (!e || resolved.get(e) !== app) return;
        const rev = p.rev(app);
        if (rev === undefined || rev <= e.written) return;
        try {
          const snap = p.snapshot(app);
          if (!snap) return;
          // The snapshot first, then its rev: a reader that sees rev N finds a snapshot at least that new.
          await p.cache.set(roomKey(id), snap, { ttl: ROOM_CACHE_TTL_S });
          await p.cache.set(roomRevKey(id), snap.rev, { ttl: ROOM_CACHE_TTL_S });
          if (map.get(id) === e && snap.rev > e.written) {
            e.written = snap.rev;
            e.checked = now();
          }
        } catch (err) {
          log({ event: "room_cache_error", code: "set", status: err instanceof Error ? err.name : "Error" });
        }
      };
      const prev = chains.get(id) ?? Promise.resolve();
      const next = prev.then(run, run);
      chains.set(id, next);
      next.then(() => {
        if (chains.get(id) === next) chains.delete(id);
      });
      return next;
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
  /** Where rooms are shared between instances. Defaults to none: rooms live only in this instance's memory. */
  cache?: RoomCache;
}

export interface Sandbox {
  rooms: Rooms;
  quota: Quota;
  /** One app outside the rooms, for `/api/health` from a visitor with no room. Never handed a mutating request. */
  lobby(): Promise<App>;
  /** The snapshot the shared cache would hold for a room's app, or `undefined` when it has no memory backend. */
  snapshotOf(app: App): RoomSnapshot | undefined;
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
  // The memory backend behind each room, for its rev and its snapshot.
  const backends = new WeakMap<App, MemoryBackend>();
  const build = async (backend: Backend, epoch?: string): Promise<App> => {
    const app = await createApp({ config, base, provider: await sharedProvider(), quota, backend, ...(deps.observer ? { observer: deps.observer } : {}), ...(epoch !== undefined ? { epoch } : {}) });
    if (backend instanceof MemoryBackend) backends.set(app, backend);
    return app;
  };
  const create = (): Promise<App> => build(deps.backend ? deps.backend() : new MemoryBackend());
  const persist: RoomPersistence = {
    cache: deps.cache ?? noRoomCache,
    rev: (app) => backends.get(app)?.rev,
    snapshot(app) {
      const b = backends.get(app);
      if (!b) return undefined;
      return { v: 1, rev: b.rev, epoch: app.epoch, clockOffsetMs: app.store.meta.get<number>("clockOffset") ?? 0, collections: b.dump() };
    },
    // The dump already holds the seeded flag, so the store loads it as it is and never reseeds.
    restore: (s) => build(MemoryBackend.fromDump(s.collections, s.rev), s.epoch),
  };
  const rooms = createRooms({ create, persist, ...(deps.cap !== undefined ? { cap: deps.cap } : {}), ...(deps.idleMs !== undefined ? { idleMs: deps.idleMs } : {}), now: deps.now ?? (() => base.now()), ...(deps.newId ? { newId: deps.newId } : {}) });
  let lobby: Promise<App> | undefined;
  return {
    rooms,
    quota,
    snapshotOf: (app) => persist.snapshot(app),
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
  resolve(req: Request, opts: { create: boolean }): Promise<{ app: App; setCookie?: string; done?: () => Promise<void> }>;
}

export function roomSource(sandbox: Sandbox): AppSource {
  return {
    async resolve(req, { create }) {
      const id = readCookie(req, ROOM_COOKIE);
      if (!create) return { app: await (sandbox.rooms.peek(id) ?? sandbox.lobby()) };
      const room = await sandbox.rooms.get(id, { read: req.method === "GET" || req.method === "HEAD" });
      return { app: room.app, done: () => sandbox.rooms.commit(room.id, room.app), ...(room.created ? { setCookie: roomCookie(room.id, req) } : {}) };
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
    g[KEY] = config.mode === "sandbox" ? roomSource(createSandbox({ config, cache: roomCacheFromEnv() })) : singleSource(getApp);
  }
  return g[KEY] as AppSource;
}
