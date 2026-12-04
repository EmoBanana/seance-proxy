# Tasks: cache-budget (spec 18)

Do not touch `core/`, `mcp/`, `seance-familiar/`, the guided-demo behaviour or spec 17's room rules. No new dependency.

- [x] 1. Branch `cache-budget` from `main`
- [x] 2. `server/room-cache.ts`: `roomRevKey`, `parseRev`, `ROOM_REV_CHECK_MS`, `readKeys` on `memoryRoomCache`, rev entry name on Vercel (R1.1)
- [x] 3. `server/rooms.ts`: rev read first, snapshot only when needed, the 5 s skip for GET and HEAD, `checked` per entry, commit writes snapshot then rev; `roomSource` passes `read` (R1.2 to R1.5)
- [x] 4. `lib/poller.ts`: the 30 s hidden interval, poll at once when visible (R2)
- [x] 5. The Line's intro and `pages-copy.test.tsx` (R3)
- [x] 6. `server/__tests__/cache-budget.test.ts`: 60 s of GET polls, every mutation reads rev, stale instance, one tab's reads per minute visible and hidden; spec 17 tests adjusted only where they count cache calls or poll inside the 5 s window (R4.1, R4.2)
- [x] 7. `lib/poller.test.ts`: hidden waits 30 s, visible polls at once (R4.3)
- [x] 8. `docs/vercel-sandbox.md`: the rev key and the 5 s window
- [x] 9. typecheck, test, test:leak, test:vercel, check:pii, build, full e2e and the mcp tests, with no retries (R5.1)
- [x] 10. One PR into `main` with the reads per minute (R5.2, R5.3)
