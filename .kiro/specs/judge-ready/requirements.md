# Requirements: judge-ready (spec 14)

Judges open the hosted sandbox at different times between December and January. Each one must get the intended experience: their own exchange, a site that passes an accessibility check, and a repo with a real front door.

Out of bounds: `core/` logic, `e2e/attack-path.spec.ts`, `seance-familiar/`, and (another session is building spec 15) `mcp/`, `.kiro/settings` and `.kiro/agents`. The only new dependency is `@axe-core/playwright`, as a devDependency.

## R1. A private exchange per visitor (sandbox mode only)

1. WHEN `MODE=sandbox`, THE API SHALL pick the app for a request by the `seance_room` cookie: 128 random bits in base64url, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when the request is https, `Max-Age` 12 hours.
2. WHEN a request has no room cookie, or an unknown or malformed id, THE API SHALL create a fresh room (a freshly seeded app) and set its cookie on that response.
3. THE rooms SHALL be kept in a map capped at 50 with a 60-minute idle timeout. WHEN the cap is passed, THE least recently used room SHALL be evicted first and its `close()` called. An idle room SHALL be closed too.
4. ALL rooms SHALL share one model provider and one quota, so the per-IP and per-day limits apply across rooms. Clearing cookies, a new room or Start over SHALL NOT unlock more model calls. `createApp` SHALL accept an injected provider and quota.
5. WHEN `MODE=local`, THE API SHALL use one app and set no cookie, as before.
6. Every API handler SHALL run on the visitor's room, routed inside `server/api/router.ts` (`dispatch`), so handlers keep their shape. `/api/health` SHALL answer without creating a room. Unknown paths (404) and wrong methods (405) SHALL not create one either.
7. `POST /api/demo/fresh` SHALL reset the caller's own room to the seed and return `{ ok: true }`, with no token. Outside sandbox mode it SHALL return 403 `SANDBOX_ONLY`.
8. IN sandbox mode, the guided demo's **Start over** SHALL call `/api/demo/fresh`, clear the guided state and refresh the feed. IN local mode it SHALL keep today's behaviour (only the tour restarts).
9. Vitest SHALL cover: two cookies give isolated state; a new room starts from the seed; the quota is shared (exhaust it from room A and room B falls back to rules); LRU eviction at the cap; idle expiry with an injected clock; `/api/demo/fresh` resets only the caller's room and is 403 in local mode; local mode uses one app.
10. `e2e/rooms.spec.ts` SHALL use two browser contexts: A rings attack step 1, and B's The Line shows "The switchboard is quiet.". It SHALL take under 10 seconds.

## R2. Accessibility pass

1. `e2e/a11y.spec.ts` SHALL run `@axe-core/playwright` at 1440×900 on `/`, `/lines`, `/calls`, `/secrets`, `/quarantine`, `/audit`, `/settings` and `/agents/new` with the tags `wcag2a` and `wcag2aa`, and assert no `serious` or `critical` violations. It SHALL print each violation's id, impact and first target.
2. Whatever it finds SHALL be fixed with the smallest visual change. Contrast fixes nudge the muted or faint tokens in `app/globals.css` just enough for 4.5:1 body text, keeping the dark, brass and ecto look. Missing labels and names are added.
3. THE PR body SHALL say what changed and why, with the axe results before and after.

## R3. The front door

1. `README.md` at the repo root SHALL be exactly the attached file.
2. `README-START-HERE.md` SHALL move to `docs/build-kit/README-START-HERE.md` and `submission/` to `docs/build-kit/submission/`, with `git mv`. `prompts/` stays.

## R4. Finish

1. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and the full Playwright e2e (attack path, landing, no-sideways-scroll, rooms, a11y) SHALL pass.
2. Screenshots on the orphan branch `screenshots/judge-ready`: two contexts side by side at 1440×900 (A after step 1, B still quiet), and `/calls` after Start over at 1440×900.
3. One PR into `main` titled "Spec 14: judge-ready (a private exchange per visitor, accessibility, README)".
