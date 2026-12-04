# Design: tour-epoch (spec 16)

```
createApp ── epoch = randomUUID() ──► reset() ── epoch = randomUUID()
                   │
GET /api/state ────┴─► StateView.epoch ──► SeanceProvider.state ──► CallsPage ──► TryDrawer ──► GuidedDemo(epoch)
                                                                                                   │
                                     sessionStorage seance.guided { rung, since, epoch } ◄── syncGuided
```

## Server

- `server/app.ts`: `App.epoch` is a read-only getter over a `let epoch = randomUUID()` (from `node:crypto`). `reset()` sets a new one after the store is reseeded. Each sandbox room is its own `createApp`, so every room starts with its own epoch; the local app gets one per server start. Nothing in `rooms.ts` changes.
- `server/api/calls.ts`: the `state` handler adds `epoch: app.epoch`. It is a UUID drawn separately from the room id (`randomBytes(16)` in base64url), so it carries nothing about the room or the cookie.
- `server/api/admin.ts`: `demoFresh` returns `{ ok: true, epoch }` and `demoReset` adds `epoch` next to `now`, so the caller knows the epoch its own reset produced without a race against the state poll.

## Client

- `lib/types.ts`: `StateView.epoch: string`. `lib/api.ts`: `demoFresh` is typed `{ ok: boolean; epoch?: string }`.
- `lib/guided.ts`: `Guided.epoch?: string`; `readGuided` keeps a string `epoch`. `syncGuided(guided, epoch, now)`:
  - no stored epoch → `{ guided: { ...guided, epoch }, restarted: false }` (an older tab keeps its progress);
  - a different epoch → `{ guided: { rung: [], since: now(), epoch }, restarted: true }`;
  - the same epoch → the same object, `restarted: false`.
- `components/calls/guided-demo.tsx`:
  - New prop `epoch?: string`. An effect on `[epoch]` runs `syncGuided` against a ref holding the latest tour, so it acts once per change (StrictMode's double effect sees the already-synced tour and does nothing). When the result is a new object it is stored and written; on `restarted` it sets the notice, clears the "More to try" ticks and calls `onFresh()`.
  - The notice is a `role="status"` line in the guided section, above the step: "Your exchange started over, so the tour did too." Any ring and Start over clear it.
  - Start over in the sandbox sets a `resetting` ref while `demoFresh()` is in flight, so a state poll that already carries the new epoch is not taken for a lost room; then it stores `{ rung: [], since, epoch: <the reset's epoch> }`. In local mode it stores the current epoch. When a response has no epoch the stored tour has none, and the next state's epoch is adopted silently.
- `components/calls/try-drawer.tsx` passes `epoch` through; `app/(exchange)/calls/page.tsx` passes `st.epoch`. The page's existing `onFresh` drops the local results, bumps the feed key and refreshes state.
- The Desk's demo reset (Settings) needs no client change: the next state poll carries the new epoch and the tour restarts on the calls page.

## Tests

- `lib/guided.test.ts`: the three `syncGuided` cases.
- `server/__tests__/rooms.test.ts`: two rooms differ and an epoch is stable while its room lives; `/api/demo/fresh` changes only the caller's epoch and returns it; the epoch is not, and does not contain, the room id (fake and real ids); local mode's `/api/state` carries the app's epoch, `/api/demo/reset` and a new app change it. The existing `/api/demo/fresh` body check now expects `{ ok: true, epoch }`.
- `components/calls/calls.test.tsx`: step 3 at epoch `A` rerendered with `B` shows Step 1 of 5, the notice and one `onFresh`; an epoch-less tour keeps its progress; the notice hides after a ring; the visitor's own Start over stores the reset's epoch and shows no notice; local Start over keeps the epoch.
- `e2e/tour-restart.spec.ts`: the four-step script from the requirements, one context, 15-second timeout.
