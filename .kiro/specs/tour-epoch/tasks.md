# Tasks: tour-epoch (spec 16)

Do not touch the attack chips, `core/`, the rooms module's cookie or eviction rules, `mcp/`, `.kiro/settings`, `.kiro/agents`, the slip and Ledger components or the audit route. No new dependency.

- [x] 1. Branch `tour-epoch` from `main` (46cc9e3)
- [x] 2. `App.epoch`: a `randomUUID()` on `createApp`, a new one on every `reset()` (R1.1, R1.2)
- [x] 3. `/api/state` returns `epoch`; `/api/demo/fresh` and `/api/demo/reset` return the epoch they produced; `StateView.epoch` and the `demoFresh` type (R1.3 to R1.5)
- [x] 4. `Guided.epoch`, `readGuided` keeps it, `syncGuided` in `lib/guided.ts` (R2.1, R2.2)
- [x] 5. `GuidedDemo`: `epoch` prop, sync on change, the notice, `onFresh()` on a restart, Start over stores the reset's epoch; pass `epoch` through `TryDrawer` from the calls page (R2.3 to R2.5)
- [x] 6. `lib/guided.test.ts` (R3.1)
- [x] 7. Server tests in `server/__tests__/rooms.test.ts` (R3.2)
- [x] 8. Component tests in `components/calls/calls.test.tsx` (R3.3)
- [x] 9. `e2e/tour-restart.spec.ts` (R3.4)
- [x] 10. typecheck, test, test:leak, test:vercel, check:pii, build, full e2e with no retries (R4.1)
- [x] 11. Screenshot on the orphan branch `screenshots/tour-epoch`; one PR into `main` (R4.2, R4.3)
