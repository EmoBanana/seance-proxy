# Requirements: room-cache (spec 17)

Sandbox rooms live in each server instance's memory. On Vercel, concurrent requests are served by more than one instance, and an instance that does not know a visitor's room makes a fresh one and replaces the cookie. Measured on https://seance-proxy.vercel.app on 4 Dec: 43 sequential requests over 12 s kept one epoch, but 5 bursts of 6 concurrent requests moved the visitor to a new room, The Line left open changed room every ~2 s, and ringing step 1 restarted the tour every time ("Your exchange started over"). Before spec 16 the same loss was silent: step 4 came back `DELIVERED NO` instead of `POSSESSED`. The hosted demo, which is the judges' path, is broken.

Out of bounds: the client (`app/`, `components/`, `lib/`), `core/`, `mcp/` and the guided-demo behaviour. Local mode, the cookie format, the 50-room in-memory cap and the 60-minute idle rule stay as they are. The quota and the provider stay shared per instance.

## R1. A shared room cache (sandbox mode only)

1. `@vercel/functions` SHALL be a dependency.
2. `server/room-cache.ts` SHALL export `interface RoomCache { get(key): Promise<unknown | undefined>; set(key, value, { ttl }): Promise<void> }` and three implementations:
   - `vercelRoomCache()` wraps `getCache()` from `@vercel/functions`, imported dynamically;
   - `memoryRoomCache()` is one in-process map, for tests that stand in for two instances;
   - `noRoomCache` keeps today's behaviour.
3. THE instance SHALL use `vercelRoomCache()` only WHEN `process.env.VERCEL` is set, `noRoomCache` everywhere else, and `noRoomCache` WHEN `SEANCE_ROOM_CACHE=off`.
4. THE key SHALL be `seance:room:<room id>`. THE TTL SHALL be 3,600 seconds on every write, so it is refreshed on every write.
5. THE cache SHALL hold the room's snapshot `{ v: 1, rev, epoch, clockOffsetMs, collections }`, where `collections` is a dump of the room's memory backend: every collection as `[id, serialized value]` pairs.
6. THE snapshot SHALL hold no vault file contents and no secret values.
7. `rev` SHALL go up whenever a request changes the room: every `put`, `remove` and `clear` on `MemoryBackend` counts, which covers every store write, a `reset()` (new epoch) and a demo clock change.

## R2. Picking the room

For a request whose cookie names room `id`, `rooms.get`:

1. SHALL read the cache entry for `id`. A cache error SHALL count as a miss, be logged once, and the request carries on.
2. WHEN this instance has the room in memory and its `rev` is at least the cached `rev` (or the cache has no entry), it SHALL use it.
3. OTHERWISE, WHEN the cache has a snapshot, it SHALL build the room from it and keep it in memory, without reseeding. The room keeps the same `id`, `epoch` and `rev`; no new cookie is set.
4. OTHERWISE it SHALL make a fresh room exactly as today: new id, new cookie, new epoch.
5. AFTER the handler runs, WHEN the room's `rev` is above the last `rev` this instance wrote for it, the snapshot SHALL be written to the cache before the response is returned.
6. One room's writes SHALL run in order within an instance, so an older snapshot never lands after a newer one.
7. A failed write SHALL be logged once and SHALL never fail the request.

## R3. Fewer instances

1. `vercel.json` SHALL be `{ "$schema": "https://openapi.vercel.sh/vercel.json", "fluid": true }`.

## R4. Unchanged

1. Local mode: one app, SQLite, no cookie, no cache.
2. The quota and provider stay shared per instance; the cookie format stays.
3. The 50-room in-memory cap stays. An eviction from memory means the room is restored from the cache on its next request.
4. The MCP client keeps working (it keeps the cookie).

## R5. Tests

`server/__tests__/room-cache.test.ts`. "Two instances" are two `createSandbox` calls sharing one `memoryRoomCache()`, with one cookie jar.

1. Alternating instances: steps 1 to 4, FinOps approves Ana's line, step 5, then the sealed and quote chips, sent alternately to A and B, give `NOT_ANSWERABLE`, `DELIVERED NO`, `DELIVERED YES`, `POSSESSED`, `REFUSED_FLOOR`, `SEALED`, `QUOTE_RM12K`; the epoch and the cookie never change.
2. A stale instance: A answers steps 1 and 2, B step 3, A step 4; step 4 is `POSSESSED`.
3. Start over on A, then `/api/state` on B: B shows the seed and the new epoch.
4. Cache failure: a cache whose `get` and `set` throw changes nothing; every request answers with its usual status.
5. After the full path, the snapshot's JSON contains neither the true tools-budget figure nor any vault file's text.
6. Every write uses `ttl: 3600`.
7. A room built from a snapshot dumps the same collections as the original.
8. The existing rooms, tour-restart and attack-path tests pass unchanged.

## R6. Finish

1. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build`, the full Playwright e2e and the mcp package's tests pass, with no retries.
2. One PR into `main`, **"Spec 17: rooms that survive any instance"**, listing the cache calls each request makes and the snapshot's size after the full guided path, raw and as stored. No screenshots.
