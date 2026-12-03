# Implementation Plan

Every task, including every test task, is required (none is marked optional). Follow `.kiro/steering/style.md` on every page and component. Never commit secrets or `.env`. Do not modify `core/`, `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`; touch `server/` only to pass `jack.panel` through `/api/state`. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and `npm run test:e2e` must pass on Node 22 with no secrets.

## 1. Foundations

- [x] 1. Specs, dependencies, tokens and fonts
  - `.kiro/specs/ui-exchange/` (requirements, design, tasks); add `@fontsource/limelight`, `cormorant-sc`, `special-elite`, `inter`; remove `@fontsource/cormorant-garamond`; update `package-lock.json`
  - `app/globals.css`: Tailwind v4 `@theme` tokens, font imports, `sp-*` keyframes and classes, one reduced-motion block
  - Update `lib/contrast.test.ts` to the new palette, including the overlay-alpha check
  - _Requirements: 1.4, 1.5, 2.1 to 2.4_

- [x] 2. UI primitives and shared components
  - Restyle `components/ui/*` (buttons: primary, secondary, approve, danger; min height 44 px; badge, card, input, sheet, switch, slider, table, tooltip); chips (`status-chip`, `decision-chip`, `answer-chip`), `bits-bar`, `revealed-bar` keep their test ids and texts
  - _Requirements: 1.2, 2.3_

- [x] 3. Atmosphere
  - `components/shell/atmosphere.tsx` and its unit test (aria-hidden, pointer-events none, reduced-motion CSS)
  - _Requirements: 3.1 to 3.3_

## 2. Shell and routes

- [x] 4. Shell, side menu and route groups
  - `app/(site)` and `app/(exchange)`; move the pages; `/lines` is the lines page; replace the `history.replaceState` target; `SideMenu`, `Nav` (groups, badges, `aria-current`), status lamps, viewer switch, mode badge, sandbox banner plate
  - Unit tests: nav groups, badges and `aria-current`; chips; viewer switch; banner texts
  - _Requirements: 4.1 to 4.4, 5.1, 5.2_

- [x] 5. Server pass-through for `jack.panel`
  - `Person.panel?`, seed schema, `/api/state` jacks; `Jack.panel?` in `lib/types.ts`; one server test
  - _Requirements: 6.11_

## 3. Switchboard

- [x] 6. Board logic (`lib/board.ts`) with unit tests
  - Slots and overflow folding, panel grouping and splitting, cord path and style, tag placement (including a property-style randomised no-overlap test), focus dimming, default focus, lamp status
  - _Requirements: 6.2 to 6.7_

- [x] 7. Board components
  - `Board`, nameplates, sockets, cords with filters, tags, spare plates, panel toolbar (tabs, search, Board/List), Esc to clear, keyboard reachability
  - _Requirements: 6.2 to 6.7_

- [x] 8. Page: banner, header, patch card, requests card, directory
  - Request banner, header and "How to read the board", `PatchCard` (log2 note, latest call, actions by status), `RequestsCard` (keeps `request-card`, tighten-only edits, familiar approvals), `Directory` (line rows, house-list note), the `?request=` new-line sheet renamed "Patch a line"
  - Unit tests: log2 note, requests card text, directory rows and actions, patch card by status
  - _Requirements: 6.1, 6.8 to 6.10_

## 4. Other pages

- [x] 9. Live calls
  - Composer cabinet, chips, slips with rubber stamps, line meters, owner receipts; update the composer and call-card tests
  - _Requirements: 7.1, 7.2_

- [x] 10. Secrets, Quarantine, Audit log, Settings
  - Safe-deposit boxes and gauge, tombstones with candles, ledger page with seal, filters and CSV export, settings dial and sections; update the page tests
  - _Requirements: 7.1, 7.3 to 7.6_

## 5. Builder and Welcome

- [x] 11. Plug in an agent
  - `lib/policy-schema.ts`, `lib/builder.ts`, `components/builder/*`, `/agents/new`; unit tests: all three samples validate, the client schema agrees with the server schema, floor rules, output shape
  - _Requirements: 8.1 to 8.4_

- [x] 12. Welcome page
  - `app/(site)/page.tsx` and `components/landing/*`
  - _Requirements: 9.1_

## 6. Wrap-up

- [x] 13. Steering, e2e and CI
  - Rewrite `.kiro/steering/style.md`; update the e2e nav link to "Switchboard"; add the landing smoke test; `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build`, `npm run test:e2e` all green
  - _Requirements: 1.3, 10.1, 10.2_

- [x] 14. Browser review, screenshots and pull request
  - Build for production in sandbox mode with `LLM_PROVIDER=rules`, play the attack chips, open every page at 1440×900 (plus Welcome, and the Switchboard at 390 px wide) and save one PNG each; look at each one and fix anything unreadable, clipped or inaccessible
  - Commit the PNGs to an orphan branch `screenshots/ui-exchange`, embed them in the PR description with commit-pinned `?raw=true` URLs, open the PR into `main` with `gh api`
  - _Requirements: 1.4_
