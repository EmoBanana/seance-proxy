# Implementation Plan

Every task, including every test task, is required (none is marked optional). Follow `.kiro/steering/style.md` on every page and component. Never commit secrets or `.env`. Do not modify `core/`, `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`, and do not touch `server/`. `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and `npm run test:e2e` must pass on Node 22 with no secrets.

## 1. Foundations

- [x] 1. Spec files and atmosphere
  - `.kiro/specs/ui-declutter/` (requirements, design, tasks)
  - Simplify `components/shell/atmosphere.tsx` and `app/globals.css`: vignette, fog (ecto 7%, parchment 5%, blur 26px, 30 s), static grain 5%; remove orbs, grain jitter and h1 breathe; keep the reduced-motion block and the candle and flicker keyframes
  - Update the atmosphere test and `lib/contrast.test.ts` for the new alphas
  - _Requirements: 2.3, 2.4_

- [x] 2. Page header and the page pattern
  - `PageHeader` takes eyebrow, title, one sentence; plain-name eyebrows on every page
  - _Requirements: 3.1_

## 2. Shell

- [x] 3. Side menu
  - Wordmark without tagline, Plug in an agent, six icon links with plain labels and the two badges, "Viewing as" at the bottom; delete the sandbox banner, mode badge, status lamps and model chip; update `shell.test.tsx`
  - _Requirements: 2.1, 4.1 to 4.3_

## 3. Switchboard

- [x] 4. Patch bay logic (`lib/patchbay.ts`) with unit tests
  - Columns, groups by panel, rows, cells, looks, lamps, default selection order, filters, search, roving moves; trim `lib/board.ts` and its tests to what remains
  - _Requirements: 5.4 to 5.10_

- [x] 5. Patch bay components and side panel
  - `PatchBay`, `JackCell`, filters, attention pill, side panel with the four modes, the request card with "Adjust before approving", the inline new-line form (`fixedFrom`, `fixedTo`, `compact`, labels); delete the cord board components, directory, patch card, requests card, request banner and the lines table
  - _Requirements: 5.1 to 5.3, 5.11 to 5.13_

- [x] 6. Page `/lines` and its tests
  - Header, attention pill, two columns, sheet, polls; component tests: grid, cell looks, selection ring, roving focus and arrow keys, filters and search, side panel modes, the request flow, the empty-jack form
  - _Requirements: 5.1 to 5.13, 7.2_

## 4. Other pages

- [x] 7. Live calls
  - One column, compact composer, no meters, no receipts box, calmer slips; update the composer and call-card tests
  - _Requirements: 6.1_

- [x] 8. Secrets, Quarantine, Audit log
  - Boxes two per row, narrowed-by format, vault tabs only for several vaults, tombstones only, 96 px seal and one-line filters; update the page tests
  - _Requirements: 6.2 to 6.4_

- [x] 9. Settings
  - Four sections and "Advanced"; dial names; the one-line key notice; "Demo controls"; update the dial test
  - _Requirements: 2.2, 6.5_

- [x] 10. Plug in an agent and Welcome
  - Stepper with Back and Next and a progress rail; Welcome without the sandbox note and with the new footer
  - _Requirements: 6.6, 6.7_

## 5. Wrap-up

- [x] 11. Copy sweep and page tests
  - Page-pattern test (eyebrow and sentence length for every page) and the banned-words test (Gemini, Gemma, Ollama, sandbox) over every rendered page
  - _Requirements: 2.2, 3.2, 7.2_

- [x] 12. Steering and e2e
  - Update `.kiro/steering/style.md`; delete the two e2e `beforeAll` assertions; `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build`, `npm run test:e2e` all green
  - _Requirements: 1.2, 7.1, 7.3_

- [x] 13. Browser review, screenshots and pull request
  - Build for production with `LLM_PROVIDER=rules`, play the attack chips, take one 1440×900 viewport PNG per page and the Switchboard at 390 px wide; look at each and fix anything unreadable, clipped or crowded
  - Commit the PNGs to the orphan branch `screenshots/ui-declutter`, embed them in the PR description with commit-pinned `?raw=true` URLs, open the PR into `main` with `gh api`
  - _Requirements: 8.1, 8.2_
