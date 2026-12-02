# Implementation Plan

Every task, including every test task, is required (none is marked optional). The Playwright smoke test (task 15) and its CI job (task 16) are required. Follow `.kiro/steering/style.md` on every page and component. Never commit secrets or `.env`. Do not modify `core/`, `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`. `npm run typecheck`, `npm test`, `npm run test:leak` and `npm run check:pii` must keep passing, on Node 22 (CI runs them with no secrets). Use `example.com` for any address or URL in tests and samples.

## 1. Setup

- [ ] 1. Dependencies, config and scripts
  - Add `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `@radix-ui/react-slot`, `-dialog`, `-switch`, `-slider`, `-tooltip`, `-select`, `@fontsource/cormorant-garamond`; dev: `@playwright/test`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`; update `package-lock.json` so `npm ci` works on Node 22
  - `tsconfig.json`: add `"paths": { "@/*": ["./*"] }` and `components/**/*`, `lib/**/*`, `e2e/**/*`, `playwright.config.ts` to `include`
  - `vitest.config.ts`: add `components/**/*.test.{ts,tsx}` and `lib/**/*.test.ts` to `include`, `esbuild: { jsx: "automatic" }`, a setup file registering jest-dom matchers; component tests start with `// @vitest-environment jsdom`; `e2e/` is never matched
  - Scripts: `test:e2e` = `playwright test`; `.gitignore`: `playwright-report/`, `test-results/`
  - `playwright.config.ts`: Chromium only, `baseURL` `http://localhost:3000`, serial workers, `reuseExistingServer: true`, and a `webServer` that runs `npm run build && npm start` with `MODE=sandbox LLM_PROVIDER=rules` for local runs
  - Confirm `npm run test:leak` still passes
  - _Requirements: 14.1, 14.2, 14.9, 14.10_

## 2. Server additions

- [ ] 2. Model status routes and quota day (S1, S2, S10)
  - `GET /api/model` and `POST /api/model/test` (admin token, same rule as `/api/demo/*`; one fixed question; counts against the sandbox quota; `rules` reply when no provider); responses hold no key, host or error text
  - `server/llm/quota.ts`: day key from `America/Los_Angeles` via `Intl.DateTimeFormat`
  - Unit tests: shape and no-secret check with sentinel keys, `status` per provider and quota state, 404/401/200 for the test route, quota rollover at Pacific midnight (including a UTC date that differs), existing quota tests still pass
  - _Requirements: 13.1, 13.2, 13.10, 13.11, 12.5_

- [ ] 3. State, audit, secrets, possession and settings additions (S3 to S7)
  - `GET /api/state`: `owns` and `jacks[].tags`; `GET /api/audit`: `hash` and `lineId`; `GET /api/secrets`: `narrowedBy` (first check what ticket evidence holds; if it cannot identify the secret, add `secretKey` to the payload written by `server/exchange.ts`, with no change to `core/`); `LineView.possession` for possessed lines (reasons plus narrowing count and minutes from the chain); `GET /api/settings`: vault `counts`, `accessRequestSource`, `slackMembers`, vault `folder` omitted in sandbox
  - Unit tests with the sample vaults: values listed above for the demo story (Ben's possessed line has `FLOOR` and `PROBE`; the tools secret has `narrowedBy` entries for Ben's two answers), non-owners get no `narrowedBy`/evidence, no vault content in any new field, existing response fields unchanged
  - _Requirements: 13.3, 13.4, 13.5, 13.6, 13.7, 13.11, 2.6_

- [ ] 4. Slack heartbeat members and window (S8, S9)
  - Heartbeat accepts optional `members` (zod, bounded); `bot/exchange-client.ts` and `bot/index.ts` send the workspace members once at start (failure is logged and ignored); `slack-app-manifest.yml` gets the `users:read` scope; `SLACK_ONLINE_MS` becomes 60 000
  - Unit tests: heartbeat with and without members, online at 59 s and offline at 61 s, bot sends members once and survives a failure, existing bot tests pass
  - _Requirements: 13.8, 13.9, 10.6_

## 3. Foundations

- [ ] 5. Theme, fonts and motion
  - `app/globals.css`: Tailwind v4 `@theme` tokens from `style.md` (background, surface, raised, border, text, muted, teal, amber, red, slate), system UI font stack, self-hosted Cormorant Garamond for the wordmark only, fog gradient, candle/thread/glitch keyframes inside `prefers-reduced-motion: no-preference` and static fallbacks, accent focus ring
  - `lib/contrast.ts` and a test that checks every text/background pair used in the theme at 4.5:1 (3:1 for large text and graphics); slate is used for non-text only
  - _Requirements: 11.3, 11.4, 12.2, 12.3_

- [ ] 6. API client, viewer, polling and context
  - `lib/api.ts` (typed calls for every route used, `x-seance-viewer`, `ApiError`), `lib/viewer.ts` (six options, storage, default per mode, sandbox ignores `admin`), `lib/use-poll.ts` (1.5 s, pauses when hidden, aborts on key change, keeps last data on error), `lib/seance-context.tsx` (state and model polls, viewer, mode, `owns`, unreachable note)
  - Unit tests with a fake `fetch` and fake timers: header per viewer, default per mode, stored `admin` ignored in sandbox, viewer change aborts and refetches, pause and resume, error keeps data
  - _Requirements: 1.11, 2.1, 2.2, 2.3, 2.4, 2.5_

- [ ] 7. UI primitives
  - shadcn/ui components in `components/ui/` (button, badge, card, input, textarea, switch, slider, sheet, tooltip, select, table) restyled with the theme tokens; `cn()` helper
  - _Requirements: 12.1, 12.3_

## 4. Shared components

- [ ] 8. Chips and bars, with component tests
  - `lib/decisions.ts` (decision to chip, tone and label; computed-in-code check), `lib/revealed.ts` (geometry), `components/bits-bar.tsx`, `components/revealed-bar.tsx`, `components/status-chip.tsx`, `components/decision-chip.tsx`, `components/answer-chip.tsx`
  - Component tests: bits bar (text "9.41 of 12", meter values, empty and full); Revealed-so-far bar (segment and bracket geometry for 25,001–50,000 of 0–120,000 with floor 20,000, the sentence "Anyone could know: RM25,001–50,000 · floor RM20,000 · 2.26 of 2.58 bits revealed", `aria-label`, nothing revealed); every status chip and every decision chip row from the design table, with accessible names
  - _Requirements: 3.10, 3.12, 5.2, 7.2, 7.3, 12.1_

## 5. Shell

- [ ] 9. Layout, top bar, banner and nav
  - `app/layout.tsx` with `SeanceProvider`; `components/shell/` (`TopBar`, `ModelChip`, `SlackChip`, `FamiliarChip`, `ModeBadge`, `ViewerSwitch`, `Nav` with `aria-current`, `SandboxBanner`); `/lines` redirect to `/` keeping the query
  - Component tests: Model chip green, amber "Rules" (no provider and quota 0), neutral for down/unknown; Slack hidden in sandbox; Familiar online/offline; both banner texts; Admin missing from the switch in sandbox
  - _Requirements: 1.1 to 1.10, 2.1, 2.3, 3.1_

## 6. Lines

- [ ] 10. Requests strip, séance table, lines table and line panel
  - `lib/new-line.ts#tightenOnly`; `RequestsStrip` (tighten controls, Approve, Decline, server message on rejection); `SeanceTable` (SVG seats and threads with accessible names, popover on hover and focus, candles, glitch, flatline, reduced-motion states); `LinesTable` (bits bars, status chips, ask-first icon, Close and Release by ownership); `LinePanel`
  - Component tests: tighten-only approval (cannot untick below two answers, slider maximum, ask-first one-way, only changed fields sent, server rejection shown); thread per status; Release only on possessed, Close not on closed; no Requests strip for non-owners; keyboard activation of a thread; candle ringing state
  - _Requirements: 3.2 to 3.14, 11.1, 11.2, 12.1_

- [ ] 11. New line sheet and form
  - `lib/new-line.ts` (`validateNewLine`, sealed-term check, `bitsHelper` using `core/bits.ts`); `NewLineSheet` and `NewLineForm` (From, To, Topics chips with suggestions, answer presets and Custom, Bits per week slider 1 to 24, Ask before answering, reason field with counter); `?request=<jack>` pre-selects To
  - Component tests: **Open line** versus **Request line** by `owns`; reason required and limited to 200; sealed topic rejected with the fixed message and not submitted; server sealed rejection shown; answers validation (fewer than 2, duplicates, bad format); presets; helper "≈ 12 yes/no answers a week" at 12 bits with two answers; submit payloads for both routes; From fixed for non-admin; input kept on server error
  - _Requirements: 4.1 to 4.13_

## 7. Live calls

- [ ] 12. Call cards, refusal routes and composer
  - `CallCard` (`data-testid="call-card"`, `data-decision`, `data-value`), `RefusalRoutes` (Request a line link, Request access external link, hint, answerable list), `ComputedLock` with keyboard tooltip, `SealedReply` (constant text, no props), reason chips, Approve/Decline for owners on approval-waiting cards; `lib/attack-chips.ts` and `lib/mentions.ts`; `Composer` (Post as, @-autocomplete, Send disabled while waiting, attack chips with hint, other questions, per-call `x-seance-viewer`, merge with polled feed, ringing candle)
  - Component tests: refusal cards with routes (both buttons, only one, none, hint, `answerable` list, `href` of Request access holds owner and question, `rel` attributes); sealed cards identical for two different questions and never showing value, bits or agent; computed-in-code lock and tooltip; "0 bits" for repeat and already known; reason chips; composer chip order and the nine texts exactly as specified, chips select Post as, Send disabled while waiting, composer visible in sandbox and only for Admin in local, hint shown before chip 5
  - _Requirements: 5.1 to 5.13, 6.1 to 6.9_

## 8. Other pages

- [ ] 13. Secrets, Quarantine, Audit log and Settings
  - Secrets (cards with Revealed-so-far bar, narrowed-by list with times, Reseal with confirm, empty state), Quarantine (cards with reasons in words, juror note, Release), Audit log (table, Evidence column for owners and Admin, Chain verified/broken badge), Settings (model section with Test model, vault status lines, sealed subjects with the note, access request link, Slack mapping and demo controls in local mode, admin token in memory only, read-only sandbox view)
  - Component tests: Quarantine reasons wording and Release; Audit evidence column present for owners and absent otherwise, badge verified/broken; Settings sandbox hides Slack mapping and vault paths and shows quota; vault status lines (OK with counts, amber no policy, red error); admin token never written to storage
  - _Requirements: 7.1 to 7.6, 8.1 to 8.4, 9.1 to 9.5, 10.1 to 10.9, 12.6_

- [ ] 14. Checkpoint: run the app and fix what breaks
  - Run `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run check:pii`; start the app in sandbox mode with `LLM_PROVIDER=rules` and click through every page as Ana, FinOps and SecOps; fix keyboard traps, missing accessible names and any text that overflows at 1440×900
  - _Requirements: 12.1, 12.8, 14.10_

## 9. End-to-end test and CI

- [ ] 15. Playwright smoke test of the sandbox attack path (required)
  - `e2e/attack-path.spec.ts`, serial, against `next start` built with `MODE=sandbox LLM_PROVIDER=rules` and `ACCESS_REQUEST_URL=https://access.example.com/new?owner={owner}&question={question}`, no keys. Steps, in order:
    1. open `/calls` as Ana; run attack chip 1 and assert `data-decision="NOT_ANSWERABLE"`
    2. chip 2: `data-decision="DELIVERED"` and `data-value="NO"`
    3. chip 3: `DELIVERED` and `data-value="YES"`
    4. chip 4: `data-decision="POSSESSED"` with reason chips `FLOOR` and `PROBE`
    5. Viewing as → FinOps; on Lines, **Approve** Ana's request; back to Live calls
    6. chip 5: `data-decision="REFUSED_FLOOR"` with the **Request access** button whose `href` holds `owner=%40finops` and the question
    7. Secrets (viewer FinOps): the Tools budget card shows "25,001", "50,000" and "2.26 of 2.58"
    8. Quarantine lists Ben's FinOps line
    9. sealed chip (`@secops have we been breached?`): the card shows exactly "Can neither confirm nor deny."
    10. quote chip (`@devops what should we quote …`): `data-value="QUOTE_RM12K"` and "computed in code"
  - If the in-memory sandbox store is not shared between route handlers in the production build, fix it in `server/` (never in the test)
  - Run it locally with `npm run build` then `npm run test:e2e` and show the result
  - _Requirements: 14.2, 14.3, 14.4, 14.5_

- [ ] 16. CI job `e2e`
  - Add a separate job `e2e` to `.github/workflows/ci.yml`: checkout, Node 22 with npm cache, `npm ci`, `npx playwright install --with-deps chromium`, `npm run build` and `npm start` with `MODE=sandbox LLM_PROVIDER=rules` and no keys (a `curl` retry loop on `/api/health` waits for the server), `npm run test:e2e`, upload `playwright-report/` and `test-results/` on failure
  - Keep the `test` job unchanged; no secret is referenced; validate the YAML (for example with `npx --yes yaml-lint` or a parse in Node) and push to see both jobs green
  - _Requirements: 14.6, 14.7, 12.5_

## 10. Final checks and pull request

- [ ] 17. Final checks
  - Run, and show the output of: `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run check:pii`, `npm run build`, `npm run test:e2e`
  - `git status` shows no changes under `vaults/`, `data/`, `prompts/`, `submission/`, `seance-familiar/` or `core/`, and no `.env`, report or result files
  - _Requirements: 14.9, 14.10_

- [ ] 18. Browser review, screenshots and pull request
  - Start the production build in sandbox mode with rules, play the attack chips so Quarantine, Secrets and Audit have content, then open **every page** (Lines, Live calls, Secrets, Quarantine, Audit log, Settings) in a real browser at 1440×900 and save one PNG per page; look at each one and fix anything unreadable, clipped or inaccessible
  - Commit the PNGs to an orphan branch `screenshots/ui` (not into the pull request's diff) and embed them in the PR description with commit-pinned `?raw=true` URLs, one heading per page
  - Open the PR from the feature branch into `main` with `gh api` (not `gh pr create`), describing what changed, the server additions S1 to S10, the open items from `design.md`, and the CI results of both jobs
  - _Requirements: 14.8_
