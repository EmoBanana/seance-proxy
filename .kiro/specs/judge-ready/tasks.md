# Tasks: judge-ready (spec 14)

Do not touch `core/` logic, `e2e/attack-path.spec.ts`, `seance-familiar/`, `mcp/`, `.kiro/settings` or `.kiro/agents`. The only new dependency is `@axe-core/playwright` (devDependency).

- [x] 1. Branch `judge-ready` from `main`; add `@axe-core/playwright` as a devDependency
- [x] 2. `e2e/a11y.spec.ts` (eight pages, 1440×900, `wcag2a` + `wcag2aa`, fail on serious or critical, print id, impact and first target); run it on `main`'s code and record the before results, including the hand check of axe's "incomplete" contrast items
- [x] 3. `createApp` accepts an injected `quota`; `reset()` leaves an injected quota alone (R1.4)
- [x] 4. `server/rooms.ts`: `createRooms` (LRU cap 50, 60-minute idle, `close()` on eviction), `createSandbox` (one provider, one quota, a lobby app), cookie read and write, `roomSource`, `singleSource`, `getSource` (R1.1 to R1.5)
- [x] 5. `createDispatch(source)` in `server/api/router.ts`; `handle(pick, appOf)`; `/api/health` without a room; Set-Cookie on a new room (R1.6)
- [x] 6. `POST /api/demo/fresh` (sandbox only, 403 `SANDBOX_ONLY` otherwise, no token) (R1.7)
- [x] 7. `server/__tests__/rooms.test.ts`: isolation, seed, shared quota, LRU at the cap, idle expiry on an injected clock, `/api/demo/fresh`, local mode, health without a room (R1.9)
- [x] 8. Start over: `api.demoFresh()`, `GuidedDemo` `mode` and `onFresh`, `TryDrawer` pass-through, the calls page drops and refetches its feed; component tests for sandbox, failure and local (R1.8)
- [x] 9. `SeanceProvider`: the model poll waits for the first state answer, so a first visit opens one room
- [x] 10. `e2e/rooms.spec.ts`: two contexts, A rings step 1, B is quiet, under 10 seconds (R1.10)
- [x] 11. Accessibility fix: `CALLER_DIM` 0.55 → 0.75 on the cord board; `lib/contrast.test.ts` guards it; `style.md` updated (R2.2)
- [x] 12. `README.md` verbatim; `git mv` `README-START-HERE.md` and `submission/` into `docs/build-kit/` (R3)
- [x] 13. typecheck, test, test:leak, test:vercel, check:pii, build, full e2e (R4.1)
- [x] 14. Screenshots on the orphan branch `screenshots/judge-ready`; one PR into `main` with the axe results before and after (R4.2, R4.3)
