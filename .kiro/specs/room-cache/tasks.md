# Tasks: room-cache (spec 17)

Do not touch the client (`app/`, `components/`, `lib/`), `core/`, `mcp/` or the guided-demo behaviour.

- [x] 1. Branch `room-cache` from `main` (769162e); add `@vercel/functions` (R1.1)
- [x] 2. `MemoryBackend.rev`, `dump()`, `fromDump()` (R1.5, R1.7)
- [x] 3. `server/room-cache.ts`: `RoomCache`, `noRoomCache`, `memoryRoomCache()`, `vercelRoomCache()`, `roomCacheFromEnv()`, key, TTL, `parseSnapshot` (R1.2 to R1.5)
- [x] 4. `AppDeps.epoch` (R2.3)
- [x] 5. `rooms.get` reads the cache, restores or makes a fresh room; `rooms.commit` writes in order per room; `createSandbox` snapshot and restore; `AppSource.done`; `getSource` picks the cache (R2.1 to R2.7, R4)
- [x] 6. The router awaits `done()` after the handler (R2.5)
- [x] 7. `vercel.json` with `fluid: true` (R3.1)
- [x] 8. `server/__tests__/room-cache.test.ts` (R5.1 to R5.7)
- [x] 9. `docs/vercel-sandbox.md` and `.env.example`: the room cache and `SEANCE_ROOM_CACHE`
- [x] 10. typecheck, test, test:leak, test:vercel, check:pii, build, full e2e and the mcp tests, with no retries (R5.8, R6.1)
- [x] 11. Measure cache calls per request and the snapshot size; one PR into `main` (R6.2)
