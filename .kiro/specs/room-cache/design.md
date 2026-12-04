# Design: room-cache (spec 17)

```
request ─► roomSource.resolve ─► rooms.get(id) ─┬─ cache.get("seance:room:<id>")   (error = miss, logged)
                                                 ├─ in memory, rev ≥ cached rev ──► use it
                                                 ├─ cached snapshot ─────────────► restore (same id, epoch, rev; no cookie)
                                                 └─ neither ─────────────────────► fresh room (new id, cookie, epoch)
handler runs on the room's App
router ─► resolved.done() ─► rooms.commit(id, app) ─► rev > written? ─► cache.set(key, snapshot, { ttl: 3600 })
                                                       (one ordered chain per room id; failure logged, never thrown)
```

## `server/room-cache.ts`

- `RoomCache { get(key): Promise<unknown | undefined>; set(key, value, { ttl }): Promise<void> }`.
- `noRoomCache`: `get` resolves `undefined`, `set` does nothing. `createRooms` recognises it and skips the cache work entirely (no snapshot is built), so non-Vercel sandboxes behave exactly as before.
- `memoryRoomCache()`: a `Map` holding `JSON.stringify(value)` and the expiry; `get` parses a copy, so two sandboxes sharing it never share objects. It records every `set`'s options in `writes` for the TTL test.
- `vercelRoomCache()`: `await import("@vercel/functions")` on first use, then `getCache({ keyHashFunction: sha256 hex })`. The library's default key hash is a 32-bit djb2, where two rooms could collide and one visitor could load another's room; SHA-256 rules that out. `set` passes `name: "seance:room"`, because the library otherwise labels the entry with the key, which would put the room id (a bearer credential) in Vercel's observability. `null` from `get` becomes `undefined`.
- `roomCacheFromEnv(env)`: `SEANCE_ROOM_CACHE=off` → `noRoomCache`; `VERCEL` set → `vercelRoomCache()`; else `noRoomCache`.
- `ROOM_CACHE_TTL_S = 3600`, `roomKey(id) = "seance:room:" + id`.
- `RoomSnapshot = { v: 1; rev; epoch; clockOffsetMs; collections: Record<string, [string, string][]> }` and `parseSnapshot(raw)`, which checks the shape (version, integer `rev`, string `epoch`, finite offset, only known collection names, string pairs). Anything else is treated as a miss.

## `server/store.ts`

`MemoryBackend` gains:

- `rev`: a counter that goes up on every `put`, `remove` and `clear`. Every store write in a room goes through these three, so a ticket, a result, `reset()` (it clears every collection) and the demo clock (`meta.set("clockOffset")`) all raise it. Reads never do, so the polling `GET /api/state` and `GET /api/calls` never write to the cache.
- `dump()`: every collection in `COLLECTIONS` order, as `[id, serialized JSON]` pairs, straight from the strings it already keeps.
- `static fromDump(collections, rev)`: a backend with exactly those strings and that `rev`.

The store only ever holds what the seed and the engine put there: policies' secret *ranges* (`lo`, `hi`, `floor`), tickets, results with delivered answers (`YES`/`NO`, quotes), lines and settings. Vault files are read from disk by `server/vault/policy.ts` on each question and never stored, so the snapshot cannot hold them; the test proves it for the tools budget and every vault file.

## `server/app.ts`

`AppDeps.epoch?: string`: a restored room starts with the snapshot's epoch instead of a new `randomUUID()`. `reset()` still draws a new one.

## `server/rooms.ts`

- `createRooms` gains an optional `persist: { cache, rev(app), snapshot(app), restore(snapshot) }`. Without it (or with `noRoomCache`) `get` is today's code path, so the eviction tests run unchanged.
- An `Entry` keeps `app`, `last`, and `written`: the `rev` this instance knows to be in the cache (−1 for a fresh room, the snapshot's `rev` for a restored one).
- `get(id)` with persistence:
  1. `id` must match the 22-character pattern, else a fresh room (no cache read).
  2. `cache.get(roomKey(id))`, parsed; a throw or an invalid value is a miss, logged once as `room_cache_error` with `code: "get"`.
  3. If the map has the room and its `rev` ≥ the cached `rev`, use it. On a miss with the room in memory, `written` is set to −1 so the next commit republishes it (an entry the cache evicted or expired comes back).
  4. Else, with a snapshot, replace the entry synchronously with a restoring one (`written = snapshot.rev`) and close the stale app. A second concurrent request on this instance then finds the restoring entry and shares it instead of restoring twice. If restoring throws, it is logged (`code: "restore"`) and the visitor gets a fresh room.
  5. Else a fresh room, as today, including the cap.
- `commit(id, app)`: skipped when the entry for `id` is gone or now holds another app (a newer snapshot replaced it). Otherwise it is chained on a per-id promise: when its turn comes it reads `rev`, returns if `rev ≤ written`, builds the snapshot at that moment (so a later link always carries the newest state), `await cache.set(key, snapshot, { ttl: 3600 })`, and sets `written`. A throw is logged once (`code: "set"`) and swallowed.
- `createSandbox` gains `cache?: RoomCache`. It keeps a `WeakMap<App, MemoryBackend>` for the rooms it makes; `snapshot(app)` is `{ v: 1, rev: backend.rev, epoch: app.epoch, clockOffsetMs: meta clockOffset ?? 0, collections: backend.dump() }`; `restore(s)` is `createApp({ …, backend: MemoryBackend.fromDump(s.collections, s.rev), epoch: s.epoch })`. The clock offset is already in the `meta` collection; `clockOffsetMs` is kept at the top for readability and is not applied twice. A room whose backend is not a `MemoryBackend` is never persisted.
- `AppSource.resolve` returns an optional `done(): Promise<void>`; `roomSource` sets it to `rooms.commit(room.id, room.app)`. `getSource()` passes `roomCacheFromEnv()`.

## `server/api/router.ts`

After the handler, `await resolved.done?.()` inside a `try`, before the cookie is appended and the response returned. Awaiting is what makes the next request, on any instance, see the change.

## Cache calls per request

| Request | Reads | Writes |
| --- | --- | --- |
| No cookie (fresh room) | 0 | 1 (the seeded room) |
| Known room, nothing changed (polls) | 1 | 0 |
| Known room, the request changed it | 1 | 1 |
| Known room the cache lost, still in this instance's memory | 1 | 1 (republish) |
| `GET /api/health` with no room | 0 | 0 |
| Local mode, `noRoomCache` | 0 | 0 |

The PR body carries the measured counts and the snapshot size after the full guided path.

## Limits

- Two instances changing the same room at the same moment: the later write wins. Fluid compute (`vercel.json`) makes this rare by sending concurrent requests to one instance.
- Work that finishes after its response (a call over the 25 s wait) is written by the room's next request on that instance.
- The Runtime Cache is regional and ephemeral; an evicted room falls back to today's behaviour (a fresh room and the tour's restart notice).

## Tests

`server/__tests__/room-cache.test.ts`, with two sandboxes on one `memoryRoomCache()` and one cookie jar that refuses to change, covers R5.1 to R5.7, plus `rev` going up on reset and on the demo clock, and the cache selection from the environment.
