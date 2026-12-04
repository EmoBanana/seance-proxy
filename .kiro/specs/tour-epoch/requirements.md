# Requirements: tour-epoch (spec 16)

The guided demo keeps the steps this tab rang in `sessionStorage` (`seance.guided`, `rung`). The exchange behind it is the visitor's sandbox room, held in server memory. A room can disappear while the tab stays open: it sat idle for 60 minutes, Vercel recycled the instance, or the request landed on another instance. The next request gets a fresh, seeded room under a new cookie, but the tab still believes steps 1 to 3 were rung, so the tour carries on at step 4 on an exchange that never saw steps 1 to 3. Ben's line is not possessed and step 4 comes back `DELIVERED NO` instead of `POSSESSED`. The same happens in local mode after The Desk's demo reset.

Out of bounds: the attack chips, `core/`, the rooms module's cookie and eviction rules, and (another session is building spec 15) `mcp/`, `.kiro/settings`, `.kiro/agents`, the slip and Ledger components and the audit route. No new dependency.

## R1. The server's epoch

1. THE app SHALL have an `epoch`: an opaque string, a new `randomUUID()` when `createApp` builds the app, and a new one on every `reset()`.
2. A fresh room, `POST /api/demo/fresh`, The Desk's demo reset (`POST /api/demo/reset`) and a server restart SHALL therefore each give a new epoch.
3. `GET /api/state` SHALL return `epoch` in `StateView`, in local and sandbox mode.
4. THE epoch SHALL say nothing about the room id or the cookie, which stays `HttpOnly`.
5. `POST /api/demo/fresh` (and `/api/demo/reset`) SHALL return the epoch the reset produced.

## R2. The tour follows the epoch

1. `Guided` SHALL gain `epoch?: string`, read and written with the rest of `seance.guided`.
2. `syncGuided(guided, epoch, now) → { guided, restarted }` in `lib/guided.ts` SHALL be pure:
   - WHEN `guided.epoch` is unset, it adopts `epoch` and keeps `rung`, so a tab from before this change keeps its progress;
   - WHEN `guided.epoch` differs from `epoch`, it returns `{ rung: [], since: now(), epoch }` with `restarted: true`;
   - OTHERWISE it returns `guided` unchanged.
3. `GuidedDemo` SHALL run `syncGuided` whenever the state's epoch changes and write the result.
4. ON a restart, `GuidedDemo` SHALL show one line above the step, **"Your exchange started over, so the tour did too."**, which hides after the next ring or Start over, and SHALL call `onFresh()` so the calls page drops and refetches its feed, as Start over does.
5. **Start over** SHALL store the epoch the reset produced (sandbox) or the current epoch (local), so a visitor's own Start over never shows the notice.

## R3. Tests

1. vitest `lib/guided.test.ts`: `syncGuided` adopts an epoch when there was none, keeping `rung`; restarts when the epoch differs; leaves an equal epoch alone.
2. vitest, server: two rooms have different epochs; `/api/demo/fresh` changes the caller's epoch but not another room's; `/api/state` includes `epoch` in local and sandbox mode; the epoch is not the room id.
3. Component test: `GuidedDemo` at step 3 with epoch `A`, rerendered with epoch `B`, shows "Step 1 of 5" and the notice, and `onFresh` was called once.
4. e2e `e2e/tour-restart.spec.ts`, one context at 1440×900, under 15 seconds: ring steps 1 and 2 and see "Step 3 of 5"; `context.clearCookies()` and reload; expect "Step 1 of 5" and the notice; ring steps 1 to 4 and expect step 4's slip to be `POSSESSED`.

## R4. Finish

1. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and the full Playwright e2e SHALL pass with no retries.
2. One screenshot on the orphan branch `screenshots/tour-epoch`: `/calls` at 1440×900 right after the restart, showing the notice and Step 1 of 5.
3. One PR into `main` titled "Spec 16: the tour follows the room", with the screenshot link in the body.
