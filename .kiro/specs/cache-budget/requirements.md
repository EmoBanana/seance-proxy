# Requirements: cache-budget (spec 18)

Spec 17 keeps each sandbox room in Vercel's Runtime Cache and reads the room's snapshot on every request. The Hobby plan includes 1M cache read units a month (one unit is 8 KB read); when they run out, the cache pauses until the next period. A full-demo snapshot is about 20 KB, so each read costs 3 units. A tab left open on The Line polls about twice a second, so one tab could use the month's reads in a few days and bring back the lost-room bug. Judges will use the hosted demo from December into January. This spec makes the cache cheap enough to last.

Out of bounds: `core/`, `mcp/`, `seance-familiar/`, the guided-demo behaviour and spec 17's room rules. No new dependency.

## R1. A small revision key

1. THE snapshot SHALL stay under `seance:room:<id>`. ITS `rev` SHALL also be stored under `seance:room:<id>:rev`, as a number (1 read unit).
2. WRITES: the snapshot first, then the rev, both with TTL 3,600 s.
3. FOR a mutating request (any method but GET and HEAD), the instance SHALL always read the rev key. IT SHALL read the snapshot only WHEN the cached rev is newer than the room in memory, or the room is not in memory.
4. FOR a GET or HEAD request, WHEN the room is in memory and this instance checked the room's rev within the last 5 seconds, it SHALL make no cache call. A poll may then show another instance's newest change up to 5 seconds late; mutations always check.
5. A cache error SHALL still count as a miss, be logged once, and never fail a request.

## R2. Quiet when hidden

1. THE client's polls (the state poll, the feed poll and the model poll) SHALL slow to once every 30 seconds WHILE `document.visibilityState === "hidden"`.
2. WHEN the tab becomes visible again, they SHALL poll at once and return to their normal intervals.
3. Local mode SHALL behave the same.

## R3. The Line names MCP

1. The Line's intro SHALL be: "Every call, from Slack, the web or an MCP agent, comes back as a slip with one stamp."
2. `pages-copy.test.tsx` SHALL check it.

## R4. Tests

1. Cache reads (vitest, a counting `memoryRoomCache`):
   1. Polling one instance with GETs for 60 s of injected time reads the cache at most 13 times, all of them rev reads.
   2. Every mutation reads the rev key.
   3. A stale instance still reads the snapshot and gets the newest state, as in spec 17's stale-instance test.
2. Spec 17's tests still pass, including alternating instances through the whole guided path.
3. Hidden tab (poller or hook test): with visibility hidden, a poll waits 30 s; on becoming visible, it polls at once.
4. Copy: `pages-copy.test.tsx` checks the new intro.

## R5. Finish

1. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build`, the full Playwright e2e and the mcp package's tests pass, with no retries.
2. The PR body gives the cache reads per minute for one open tab, visible and hidden.
3. One PR into `main`, titled **"Spec 18: a cache that lasts the judging"**.
