# Design: cache-budget (spec 18)

```
request ─► roomSource.resolve(read = GET|HEAD) ─► rooms.get(id, { read })
   read, in memory, checked < 5 s ago ───────────────────────────────► use memory (no cache call)
   else cache.get("seance:room:<id>:rev")  (error/invalid = miss, logged once)
        in memory and (miss or cached rev ≤ memory rev) ─────────────► use memory, checked = now (miss: republish)
        else cache.get("seance:room:<id>")  (the snapshot)
             in memory and (no snapshot or its rev ≤ memory rev) ────► use memory
             snapshot ───────────────────────────────────────────────► restore (same id, epoch, rev), checked = now
             neither ────────────────────────────────────────────────► fresh room (new id, cookie, epoch)
router ─► done() ─► rooms.commit ─► rev > written? ─► set(snapshot) ─► set(rev) ─► written = rev, checked = now
```

## `server/room-cache.ts`

- `roomRevKey(id) = roomKey(id) + ":rev"` and `parseRev(raw)`: a non-negative safe integer, else invalid.
- `ROOM_REV_CHECK_MS = 5000`.
- `memoryRoomCache()` also records every `get`'s key in `readKeys`, so a test can tell rev reads from snapshot reads.
- `vercelRoomCache().set` names rev entries `seance:room:rev` and snapshots `seance:room`, so no room id reaches Vercel's dashboards.

## `server/rooms.ts`

- `Rooms.get(id, opts?: { read?: boolean })`. Without `read` (the default), a request is treated as a mutation and always checks the rev.
- `Entry.checked`: when this instance last learned the cache's rev for the room (a successful rev read, a hit or a miss; a restore; a successful write). `-Infinity` for a fresh room before its first write. A cache error leaves it alone, so the next request tries again.
- `getPersisted(p, id, t, read)`:
  1. Bad id → fresh room, no cache call.
  2. `read` and the entry is in memory with `t - checked < 5000` → use it.
  3. Read the rev key. In memory and (miss or cached rev ≤ memory rev) → use it; a miss sets `written = -1` so the next commit republishes both keys.
  4. Read the snapshot, then settle on the map as spec 17 does: in memory and (no snapshot or snapshot rev ≤ memory rev) → use it; snapshot → restore; else fresh.
- `commit`: `set(roomKey, snapshot)`, then `set(roomRevKey, snapshot.rev)`. `written` and `checked` move only when both succeed; a failure is logged once (`code: "set"`) and the next commit tries again. Writing the snapshot first means a reader that sees rev N finds a snapshot at least as new.
- `roomSource.resolve` passes `read: req.method === "GET" || req.method === "HEAD"`.

## Client: `lib/poller.ts` and `lib/use-poll.ts`

- `PollerDeps.hiddenEveryMs` (default `HIDDEN_POLL_MS = 30_000`) and `now` (default `Date.now`).
- A tick while hidden fetches only when at least `max(everyMs, hiddenEveryMs)` has passed since the last fetch started; otherwise it waits out the remainder. After a fetch the next tick is `everyMs` away when visible, the hidden interval when hidden. So a poll that is due as the tab hides waits 30 s from its last fetch, and slow polls (settings at 60 s) never speed up.
- `usePoll` already calls `refresh()` on `visibilitychange` to visible, which fetches at once and goes back to `everyMs`. Every `usePoll` (state, feed, model and the page polls) gets the behaviour, in both modes.

## Cache reads for one open tab (The Line)

The Line runs the state poll (1.5 s), the feed poll (1.5 s) and the model poll (10 s). All are GETs, so the server makes at most one rev read per 5 s for the room on each instance it lands on, and never a snapshot read while nothing changes.

| | Requests / min | Cache reads / min, spec 17 | Cache reads / min, spec 18 |
| --- | --- | --- | --- |
| Visible | 86 | 86 snapshot reads (≈ 258 units) | ≤ 12 rev reads (12 units) |
| Hidden | 6 | 6 snapshot reads (≈ 18 units) | ≤ 6 rev reads (≤ 6 units) |

Measured in `server/__tests__/cache-budget.test.ts` with the real intervals on injected time; the PR body has the measured numbers.

## Limits

- A poll may show another instance's change up to 5 s late (spec 18 accepts this). Right after Start over on one instance, a poll answered by another instance in that window can carry the old epoch. Fluid compute keeps such splits rare.
- The counts are per instance: a tab whose polls spread over N instances costs up to N times as much.
