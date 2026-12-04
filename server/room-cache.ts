import { createHash } from "node:crypto";
import { COLLECTIONS, type BackendDump } from "./store";

/**
 * Where sandbox rooms are kept between instances. On Vercel concurrent requests can land on different instances, each
 * with its own memory, so every room's snapshot is also written here and an instance that does not know a room (or
 * knows an older one) rebuilds it from the snapshot. Local mode never uses it.
 */
export interface RoomCache {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, value: unknown, opts: { ttl: number }): Promise<void>;
}

/** Seconds. Every write sets it again, so a room lives an hour after its last change, like the 60-minute idle rule. */
export const ROOM_CACHE_TTL_S = 3600;
export const roomKey = (id: string): string => `seance:room:${id}`;
/** The snapshot's `rev` alone: a number, one read unit, read before the ~20 KB snapshot to see whether it changed. */
export const roomRevKey = (id: string): string => `${roomKey(id)}:rev`;
/** A poll on a room this instance checked this recently makes no cache call. Mutations always check. */
export const ROOM_REV_CHECK_MS = 5000;

/** The rev in `raw`, or `undefined` when it is not a non-negative safe integer. */
export function parseRev(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined;
}

/** What the cache holds for one room. No vault file contents and no secret values: the store never has them. */
export interface RoomSnapshot {
  v: 1;
  /** The room's `MemoryBackend.rev` when the snapshot was taken. */
  rev: number;
  epoch: string;
  /** The demo clock offset. It is also in the `meta` collection, which is what a restored room reads. */
  clockOffsetMs: number;
  collections: BackendDump;
}

const KNOWN = new Set<string>(COLLECTIONS);

/** The snapshot in `raw`, or `undefined` when it is missing or not a snapshot this version wrote. */
export function parseSnapshot(raw: unknown): RoomSnapshot | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, unknown>;
  if (s.v !== 1 || !Number.isSafeInteger(s.rev) || (s.rev as number) < 0) return undefined;
  if (typeof s.epoch !== "string" || s.epoch.length === 0 || s.epoch.length > 100) return undefined;
  if (typeof s.clockOffsetMs !== "number" || !Number.isFinite(s.clockOffsetMs)) return undefined;
  const c = s.collections;
  if (!c || typeof c !== "object" || Array.isArray(c)) return undefined;
  for (const [name, pairs] of Object.entries(c)) {
    if (!KNOWN.has(name) || !Array.isArray(pairs)) return undefined;
    for (const p of pairs) if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "string" || typeof p[1] !== "string") return undefined;
  }
  return s as unknown as RoomSnapshot;
}

/** Today's behaviour: every read misses and writes go nowhere. The rooms skip building snapshots for it. */
export const noRoomCache: RoomCache = {
  get: async () => undefined,
  set: async () => undefined,
};

export interface MemoryRoomCache extends RoomCache {
  /** Every `set`, in order: the key and the options it was given. */
  readonly writes: Array<{ key: string; ttl: number }>;
  /** The stored value for `key` as JSON text, as a remote cache would hold it. */
  raw(key: string): string | undefined;
  readonly reads: number;
  /** Every `get`, in order: the key it asked for. */
  readonly readKeys: string[];
}

/** One in-process map. Tests share one between two sandboxes to stand in for two instances. Values are copied through JSON. */
export function memoryRoomCache(o: { now?: () => number } = {}): MemoryRoomCache {
  const now = o.now ?? Date.now;
  const map = new Map<string, { json: string; until: number }>();
  const writes: Array<{ key: string; ttl: number }> = [];
  let reads = 0;
  const readKeys: string[] = [];
  return {
    writes,
    readKeys,
    get reads() {
      return reads;
    },
    raw: (key) => map.get(key)?.json,
    async get(key) {
      reads++;
      readKeys.push(key);
      const e = map.get(key);
      if (!e) return undefined;
      if (now() >= e.until) {
        map.delete(key);
        return undefined;
      }
      return JSON.parse(e.json);
    },
    async set(key, value, { ttl }) {
      writes.push({ key, ttl });
      map.set(key, { json: JSON.stringify(value), until: now() + ttl * 1000 });
    },
  };
}

type VercelCache = { get(key: string): Promise<unknown>; set(key: string, value: unknown, o?: { name?: string; tags?: string[]; ttl?: number }): Promise<void> };

/** Vercel's Runtime Cache: regional, shared by every instance of the project's functions. Only on Vercel. */
export function vercelRoomCache(): RoomCache {
  let cache: Promise<VercelCache> | undefined;
  const open = (): Promise<VercelCache> => {
    if (!cache) {
      const p = import("@vercel/functions").then(({ getCache }) =>
        // The library's default key hash is 32 bits, where two rooms could collide; SHA-256 cannot.
        getCache({ keyHashFunction: (k) => createHash("sha256").update(k).digest("hex") }),
      );
      cache = p;
      p.catch(() => {
        if (cache === p) cache = undefined;
      });
    }
    return cache;
  };
  return {
    async get(key) {
      const v = await (await open()).get(key);
      return v ?? undefined;
    },
    async set(key, value, { ttl }) {
      // The entry's name shows in Vercel's dashboards and defaults to the key, which holds the room id (a credential).
      await (await open()).set(key, value, { ttl, name: key.endsWith(":rev") ? "seance:room:rev" : "seance:room" });
    },
  };
}

/** `SEANCE_ROOM_CACHE=off` turns it off; on Vercel it is the Runtime Cache; anywhere else there is none. */
export function roomCacheFromEnv(env: Record<string, string | undefined> = process.env): RoomCache {
  if (env.SEANCE_ROOM_CACHE?.trim().toLowerCase() === "off") return noRoomCache;
  if (env.VERCEL) return vercelRoomCache();
  return noRoomCache;
}
