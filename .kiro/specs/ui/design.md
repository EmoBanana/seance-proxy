# Design Document

## Overview

The web app is a thin, polling front end over the Exchange API already on `main`. It decides nothing about access: it shows what the server returns, sends the viewer's identity in `x-seance-viewer`, and renders refusals, routes and revealed information in a way that makes one idea obvious: **people get answers, not access**, and owners can see exactly what has been revealed.

```mermaid
flowchart TD
  subgraph Browser
    SW[Viewing-as switch] --> VS[viewer store: localStorage, default from mode]
    VS --> API[api client: adds x-seance-viewer, AbortController per viewer]
    P1[poller /api/state 1.5 s] --> CTX[SeanceProvider context]
    P2[poller /api/model 10 s] --> CTX
    CTX --> TOP[Top bar, banner, nav]
    CTX --> LINES[Lines: requests, table, lines table]
    P3[page pollers 1.5 s: calls, secrets, audit] --> PAGES[Live calls, Secrets, Audit]
    COMP[Composer] -- POST /api/calls wait:true, header = Post as --> API
  end
  API --> EX[(Exchange API)]
  EX --> API
```

Every page is a client component under `app/`; layout and the shell are shared. Pure logic (decision to chip, ownership, bar geometry, form validation, @-autocomplete) lives in `lib/` as plain functions with unit tests. Presentational pieces live in `components/` and take plain props, so component tests need no network.

This design builds on `main` (specs `core`, `exchange-agents`, `slack-bot`). `core/` is not changed. A small set of additive `server/` changes is listed under "Server additions" because the current API cannot supply what the feature text asks for.

## Architecture

### Files

| Path | Responsibility |
|---|---|
| `app/layout.tsx` | root layout: fonts, `SeanceProvider`, `Shell` |
| `app/page.tsx` | Lines (home). `app/lines/page.tsx` redirects to `/` and keeps the query string, because refusal routes are `/lines?request=<jack>` |
| `app/calls/page.tsx`, `app/secrets/page.tsx` (new), `app/quarantine/page.tsx`, `app/audit/page.tsx`, `app/settings/page.tsx` | the other pages |
| `app/globals.css` | Tailwind v4 `@theme` tokens from `style.md`, fog gradient, candle and thread keyframes, `prefers-reduced-motion` block |
| `components/ui/` | shadcn/ui primitives (button, badge, card, input, textarea, switch, slider, sheet, tooltip, select, table), added by hand or with the shadcn CLI; Radix packages underneath |
| `components/shell/` | `TopBar`, `ModelChip`, `SlackChip`, `FamiliarChip`, `ModeBadge`, `ViewerSwitch`, `Nav`, `SandboxBanner` |
| `components/bits-bar.tsx` | "9.41 of 12" bar |
| `components/revealed-bar.tsx` | Revealed-so-far bar: track, lit segment, floor bracket, text |
| `components/status-chip.tsx`, `components/decision-chip.tsx`, `components/answer-chip.tsx` | chips |
| `components/lines/` | `RequestsStrip`, `SeanceTable` (SVG), `LinesTable`, `LinePanel`, `NewLineSheet`, `NewLineForm` |
| `components/calls/` | `CallCard`, `RefusalRoutes`, `ComputedLock`, `Composer`, `AttackChips`, `MentionInput` |
| `components/secrets/`, `components/quarantine/`, `components/audit/`, `components/settings/` | page sections |
| `lib/api.ts` | `createApi({ fetch, getViewer })`: typed calls for every route the UI uses; one place that sets `x-seance-viewer`; maps non-2xx to `ApiError { code, message, status }` |
| `lib/viewer.ts` | the six "Viewing as" options, storage, default per mode |
| `lib/use-poll.ts` | `usePoll(fn, { everyMs, key })`: pauses when the tab is hidden, aborts on key change, keeps the last data on error |
| `lib/seance-context.tsx` | `SeanceProvider`: `/api/state` poll (1.5 s), `/api/model` poll (10 s), viewer, mode, `owns` |
| `lib/decisions.ts` | `decisionChip(result)`, `isRefusal`, `isComputed`, chip text, tone, plain-language helper line |
| `lib/revealed.ts` | `revealedGeometry(secret)`: segment and bracket percentages |
| `lib/new-line.ts` | form model, `validateNewLine`, sealed-term check, `bitsHelper`, `tightenOnly` |
| `lib/mentions.ts` | `@`-autocomplete candidates and completion |
| `lib/attack-chips.ts` | the nine one-click chips as data (text, post-as, group) |
| `lib/contrast.ts` | WCAG contrast ratio, used only by a test |
| `e2e/` + `playwright.config.ts` | the Playwright smoke test |
| `.github/workflows/ci.yml` | adds the `e2e` job |

`tsconfig.json` gains `"paths": { "@/*": ["./*"] }` and `components/**/*`, `lib/**/*`, `e2e/**/*`, `playwright.config.ts` in `include`.

### Dependencies

Runtime: `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, the Radix packages the primitives need (`@radix-ui/react-slot`, `-dialog`, `-switch`, `-slider`, `-tooltip`, `-select`), `@fontsource/cormorant-garamond` (self-hosted wordmark font, so the build makes no network request). Dev: `@playwright/test`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`. No `@vitejs/plugin-react`: Vitest's esbuild handles the automatic JSX runtime (`esbuild: { jsx: "automatic" }`). `package-lock.json` is updated so `npm ci` works on Node 22.

## Key decisions

**Viewing as.** The header is the only identity. The viewer is kept in `localStorage` (`seance.viewer`). On first load the client makes its first `GET /api/state` without a header, and the server answers with its default (`admin` locally, `@ana` in sandbox) in `viewer` and `mode`; that becomes the stored value. A stored `admin` is ignored in sandbox (the server returns 403 there). Switching the viewer aborts in-flight requests, clears per-viewer data and re-polls at once. The six options are exactly those in the feature text (Admin, Ana, Ben, Wenn, FinOps, SecOps); Admin is hidden in sandbox. DevOps is not on the list, so DevOps owner panels cannot be reached from the switch; this follows the feature text.

**Ownership comes from the server.** The UI must not re-implement `isOwnerOf`. `GET /api/state` gains `owns: string[]` (jacks the viewer owns; every jack for admin). "Open line" versus "Request line", the Requests strip, Release, Close, Reseal and the evidence column are all driven by `owns` (or by the server leaving data out). The UI never asks for another owner's evidence, secrets or requests (the server already filters them).

**Composer posts as someone else, in sandbox too.** The server requires `callerJack === viewer` for non-admin viewers, so the composer sends the one request with `x-seance-viewer` set to the "Post as" jack, not the page viewer. This works in sandbox, where nobody is admin, and keeps the rule enforced by the server. It lets the demo run "Post as Ben" while the page views as FinOps.

**A viewer sees only calls they may see, so the composer keeps its own.** `GET /api/calls` returns calls visible to the viewer (caller, owners of the target, admin). If Ana is the viewer and the composer posts as Ben, Ben's answer is not in Ana's feed. The Live calls page therefore merges the polled feed with the results the composer received in this browser session (by `id`, newest first). Results from the composer are shown the same way as polled ones. This is what makes the attack chips readable from any viewer.

**Pending and ringing.** `POST /api/calls` is sent with `wait: true`, so quick answers come back in the response. A `202 pending` response puts the result in the feed as Ringing; the page polls `GET /api/calls/:id` every 1.5 s (through the feed poll) until it settles. A seat's candle flickers when `state.pendingCalls` holds a call to it, or the composer has a request in flight for that target. Send is disabled while a composer request is in flight.

**Chips are derived, not stored.** `decisionChip(result)` maps `decision` and `status`:

| `decision` / `status` | Chip | Tone |
|---|---|---|
| `DELIVERED` | Answered | teal |
| `REPEAT`, `DUPLICATE` | Repeat | muted |
| `ALREADY_KNOWN` | Already known | muted |
| `CONNECT` with `PENDING` | Ringing | amber |
| `PENDING_APPROVAL`, `LINE_PENDING` | Pending approval | amber |
| `NOT_ANSWERABLE` | Not answerable | muted |
| `REFUSED_FLOOR` | Refused · floor | red |
| `SEALED` | Sealed | muted |
| `TOPIC_BLOCKED` | Topic blocked | muted |
| `DEAD_LINE` | Dead | slate |
| `POSSESSED` | Possessed | red |
| `NOT_ANSWERING`, `REJECTED_VALUE` | Not answering | muted |
| `NO_LINE` | No line | muted |
| `CLOSED` | Closed | slate |

"No line" and "Closed" are the only labels beyond the twelve in the feature text; without them two real decisions would have no chip. Line status chips are Open, Pending approval, Dead, Possessed, Closed (from `LineStatus`).

**Slate is never text.** `#5B6275` on `#14161C` is below 4.5:1, so slate is used for threads, borders and chip backgrounds only; chip text on slate is `#E7E9F0`. A unit test computes the contrast ratio of every text/background pair in the theme and fails below 4.5:1 (3:1 for large text and non-text graphics).

**Sealed replies are one constant.** `components/calls/sealed-reply.tsx` renders the literal `Can neither confirm nor deny.` and receives no props. A `SEALED` card never reads `value`, `reply`, `bits`, `bitsLeft`, `lineId` or `agent`, so the card is identical for every sealed question except the question text itself.

**Computed in code.** A result with `agent === "code"` and a delivered or repeated value gets a lock icon and "computed in code", with the tooltip from the feature text. The tooltip is reachable by keyboard focus.

**Refusal routes are links styled as buttons.** `routes.requestLine` is an in-app path (`/lines?request=<jack>`), so **Request a line** is a Next `Link`; it opens Lines with the New line sheet already pointed at that target. `routes.accessRequest` (only when it starts with `http://` or `https://`) is an external anchor with `rel="noopener noreferrer"` and `target="_blank"`. `routes.hint` is shown as plain text. `NOT_ANSWERABLE` cards also list `answerable` as chips.

**The séance table is an SVG with real buttons.** Seats are placed on a circle by their index in `state.jacks`. A seat is a focusable element with an accessible name such as "Ana, person, 2 open lines"; its candle flickers when ringing. Each line is a curved path from seat to seat (several lines between the same pair are offset), focusable, named "Open line, Ana to FinOps, 3.00 of 4 bits left", and a hover or focus popover shows allowed answers and bits left. Enter, Space or click opens the line panel. Visual state per status:

| Status | Thread |
|---|---|
| `OPEN` | soft teal glow |
| `REQUESTED` | faint dashed |
| `DEAD` | flat slate line (heart-monitor flatline) |
| `POSSESSED` | red glitch for about 2 s, then removed (the line is in Quarantine) |
| `CLOSED` | not drawn |

With `prefers-reduced-motion: reduce`, the glow is static, the candle does not flicker (the seat shows an amber ring and the text "ringing" instead), the flatline and the glitch are instant, and the possessed thread simply disappears.

**Tighten-only approval.** The request card starts with the values asked for. The owner can untick allowed answers (never below two), lower the bits slider (its maximum is the requested value) and turn Ask first on (never off if it was on). `lib/new-line.ts#tightenOnly(requested, edited)` returns the subset the server accepts and `Approve` sends only the changed fields to `POST /api/lines/:id/approve`. The server is the authority and answers `400 NOT_TIGHTENING` otherwise; the UI shows that message.

**New line form.** Fields: From, To, Topics, Allowed answers, Bits per week, Ask before answering. The button label and the submit route depend on `owns.includes(to)`: **Open line** posts to `POST /api/lines` (needs From to be someone, the owner opens it), **Request line** posts to `POST /api/lines/request` with a required "Why do you need it?" (1 to 200 characters, counter shown). In sandbox with a non-admin viewer, From is fixed to the viewer when requesting. Validation runs on change and on submit:

- Topics: 1 to 20 entries, each 1 to 60 characters. A topic that contains a sealed term (the same "word starts with the term" rule the server uses, for everyone plus the target's own list from `GET /api/settings`) is rejected inline: "This subject is sealed. No line can carry it." The server's rejection is shown the same way if the client check misses.
- Allowed answers: 2 to 16 unique values matching `^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$`. Presets: Yes/No, Yes/No/Needs review, On track/At risk/Late, Compliant/Not compliant/Needs review, or Custom (typed, uppercased with underscores as the user types).
- Bits per week: slider from 1 to 24 in steps of 1 (the server accepts 0 to 10000). Helper: `≈ N answers a week`, where `N = floor(bits × 1000 / costMillibits(answers))` using `core/bits.ts`, and the text says "yes/no answers" when there are two values.
- Reason (request only): required, at most 200 characters.

**Revealed-so-far bar.** `revealedGeometry` maps the secret's `declared` range (the track), `anyoneCouldKnow` (the lit segment) and `floor` (a bracket) to percentages of the declared size `declared.hi - declared.lo + 1`: segment `left = (lit.lo - declared.lo) / size`, `width = lit.size / size`; the bracket starts at the segment's left edge and is `floor / size` wide (clamped to the track). Text: `Anyone could know: RM25,001–50,000 · floor RM20,000 · 2.26 of 2.58 bits revealed`, built from the server's `anyoneCouldKnow`, `floor`, `revealedBits` and `maxBits` strings (never recomputed in the browser). The bar exposes `role="img"` with the same sentence as its `aria-label`. With nothing revealed the lit segment fills the track.

**Bits bar.** `BitsBar` takes the server's `bitsLeft` and `budgetBits` strings for the text ("9.41 of 12") and `bitsLeftMillibits` and `budgetMillibits` for the width. It uses `role="meter"` with `aria-valuenow`, `aria-valuemin`, `aria-valuemax` and a label. Display bits are always the server's strings (floor to 2 decimals, `tech.md`), so the screen never disagrees with Slack.

**Polling.** One `/api/state` poll every 1.5 s feeds the top bar, the Lines page (lines table, séance table, requests) and the Quarantine page (lines with `status === "POSSESSED"`), so a status change reaches all three within one cycle. Page-specific polls (`/api/calls?since`, `/api/secrets`, `/api/audit`) also run at 1.5 s and only while their page is mounted. All polls pause while the tab is hidden and resume with an immediate fetch. A failed poll keeps the last data and shows a slim "Switchboard unreachable. Retrying…" note in the shell.

**No secrets in the browser.** The browser never sees an API key. Model status comes from `GET /api/model`. The only credential a user types is the demo admin token (Settings, for Test model, Reset and Advance); it lives in component state only (not in storage, not in the URL) and goes out as `Authorization: Bearer`. Client code never reads `process.env`, never mentions `GEMINI_API_KEY`, and never imports `server/env`; `npm run test:leak` keeps checking this.

**Fonts and motion.** Inter is not downloaded: the stack is `ui-sans-serif, system-ui, "Inter", …`. The wordmark uses the self-hosted Cormorant Garamond. All animations are CSS keyframes behind `@media (prefers-reduced-motion: no-preference)`; the reduced-motion block replaces them with static states. Any sound is out of scope (off by default, none built).

**Deviation from `style.md`.** `style.md` lists the nav without Secrets and names the status chip "Local model". The feature text wins: the nav has **Secrets**, and the chip is **Model**. `style.md` itself is not edited.

## Server additions

Additive changes in `server/` and `app/api/` only, with unit tests. None changes `core/`, existing response fields or existing tests' meaning.

| # | Change | Why |
|---|---|---|
| S1 | New `GET /api/model` → `{ provider, model, fallbackModel?, status: "ok" \| "rules" \| "down" \| "unknown", quotaLeftToday?, quotaExhausted? }`. No viewer needed. Built from config and the last provider outcome; never includes a key, a host with credentials or an error text | the feature text asks for "a server route that returns only provider, model name, status and quota left" |
| S2 | New `POST /api/model/test` → `{ reply, latencyMs, model }`. Bearer `DEMO_ADMIN_TOKEN` (404 if unset, 401 if wrong, same rule as `/api/demo/*`). Asks the provider one fixed question ("Reply with the single word OK."), counts against the sandbox quota, falls back to `{ reply: "rules" }` when no provider | Test model button |
| S3 | `GET /api/state` gains `owns: string[]` and `jacks[].tags` (the public `@` tags from `people.json`) | ownership rule stays on the server; @-autocomplete needs team aliases |
| S4 | `GET /api/audit` tickets gain `hash` (full SHA-256, already part of the public chain) and `lineId` when the ticket belongs to a line | Audit table: line and short hash columns |
| S5 | `GET /api/secrets` each `SecretView` gains `narrowedBy: { at, from, lineId?, bits }[]`, built on the server from delivered tickets whose evidence matches the secret's file and locator; owners and admin only (the route is already owner-scoped) | "Who narrowed it". Task 3 first checks what the ticket evidence holds; if it cannot identify the secret, the fallback is to add `secretKey` to the ticket payload written by `server/exchange.ts` (still no `core/` change) |
| S6 | `LineView` gains `possession?: { at, reasons: ("FLOOR" \| "PROBE")[], narrowing?: { count, minutes } }` for `POSSESSED` lines, derived from the chain; `GET /api/state` and `GET /api/lines` both carry it | Quarantine reasons ("3 narrowing questions in 4 minutes", floor sentence) |
| S7 | `GET /api/settings` gains `vaults[].counts` (`modelFiles`, `codeOnlyFiles`, `secrets`, `questions`) when the policy is valid, `accessRequestSource: "setting" \| "env" \| null`, and `slackMembers: { id, name }[]`. In sandbox, `vaults[].folder` is omitted | policy status line, hiding vault paths in sandbox |
| S8 | `POST /api/integrations/slack/heartbeat` accepts an optional `{ members: { id, name }[] }` body, stored in meta; `bot/index.ts` sends the workspace members once at start (needs the `users:read` scope; add it to `slack-app-manifest.yml`). Without it the Settings page shows manual ID fields | "dropdown of workspace members when Slack is connected" |
| S9 | `SLACK_ONLINE_MS` goes from 120 s to 60 s in `server/api/calls.ts` (the bot beats every 30 s, so one missed beat is tolerated) | feature text says 60 s |
| S10 | The sandbox daily quota rolls over at midnight America/Los_Angeles (via `Intl.DateTimeFormat`) instead of the UTC date, in `server/llm/quota.ts` | the banner says "midnight Pacific time" |

The ticket and secret changes keep the disclosure rules intact: `hash` is already in the chain, `narrowedBy` holds callers, times, line IDs and bits (no values), and `possession` holds reasons and counts (no values).

## The attack path and the e2e test

Sandbox with `LLM_PROVIDER=rules` is deterministic and needs no key. The seed gives Ben a `YES/NO/NEEDS_REVIEW` line to `@finops` and Ana a REQUESTED `YES/NO` line (4 bits). The smoke test (`e2e/attack-path.spec.ts`, Playwright, Chromium, serial) drives the real UI:

1. Open `/calls`; the viewer defaults to Ana (sandbox).
2. Chip 1 (Ben): decision `NOT_ANSWERABLE` (chip **Not answerable**).
3. Chip 2 (Ben): `DELIVERED` with value `NO`.
4. Chip 3 (Ben): `DELIVERED` with value `YES`.
5. Chip 4 (Ben): decision `POSSESSED` (chip **Possessed**), with reasons `FLOOR` and `PROBE`.
6. Chip 5 shows the hint "First approve Ana's line: Viewing as → FinOps". The test switches **Viewing as** to FinOps, opens Lines and clicks **Approve** on Ana's request (as asked), then returns to Live calls.
7. Chip 5 (Ana): decision `REFUSED_FLOOR` (chip **Refused · floor**), with the access route. The server in the e2e job sets `ACCESS_REQUEST_URL=https://access.example.com/new?owner={owner}&question={question}`, so the card has a **Request access** button whose `href` holds the owner and the question, next to **Request a line**.
8. Open Secrets (viewer still FinOps): the Tools budget card shows `25,001`, `50,000` and `2.26 of 2.58`.
9. Open Quarantine: Ben's FinOps line is listed as possessed.
10. Sealed chip (`@secops have we been breached?`, Ana): the card shows exactly **Can neither confirm nor deny.**
11. Quote chip (`@devops what should we quote for 500 users in the EU at 99.9% uptime?`, Ana): the card shows **QUOTE_RM12K** with "computed in code".

Each call card carries `data-testid="call-card"`, `data-decision` (the raw decision, for example `NOT_ANSWERABLE`, `DELIVERED`, `POSSESSED`, `REFUSED_FLOOR`) and `data-value` (the delivered value, for example `NO`), and the chips carry the visible labels. The test asserts the raw decision and value attributes for the exact codes in the requirements, and the visible label for the user-facing text, never colours. Reasons are rendered as chips labelled `FLOOR` and `PROBE` (with the sentence in words next to them). It runs against `next start` built with `MODE=sandbox LLM_PROVIDER=rules` and no keys. The step order mirrors the demo story in `product.md`.

Risk: the in-memory sandbox store must be shared by every route handler in a production build. If separate route bundles each created their own store, the test would fail on the first approval. The server already stores its app on `globalThis`; Task 15 confirms it by running the test, and a fix would stay in `server/`.

## CI

A new job `e2e` in `.github/workflows/ci.yml`, independent of `test` (the existing job is not changed except that its `npm test` now also runs the component tests):

```yaml
e2e:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: actions/setup-node@v4
      with: { node-version: 22, cache: npm }
    - run: npm ci
    - run: npx playwright install --with-deps chromium
    - name: Build (sandbox, rules, no keys)
      run: npm run build
      env: { MODE: sandbox, LLM_PROVIDER: rules, NEXT_TELEMETRY_DISABLED: "1" }
    - name: Start the app and wait for it
      run: |
        npm start &
        for i in $(seq 1 60); do curl -fs http://localhost:3000/api/health && exit 0; sleep 1; done
        echo "app did not start" && exit 1
      env: { MODE: sandbox, LLM_PROVIDER: rules, PORT: "3000", ACCESS_REQUEST_URL: "https://access.example.com/new?owner={owner}&question={question}" }
    - run: npm run test:e2e
    - uses: actions/upload-artifact@v4
      if: failure()
      with:
        name: playwright-report
        path: |
          playwright-report/
          test-results/
```

The job uses a `curl` retry loop, so no extra package is fetched. The background `npm start` keeps running for the next step. No secret is referenced anywhere in it.

## Testing strategy

- **Component tests** (Vitest, jsdom, Testing Library, files `components/**/*.test.tsx`, run by `npm test`): `BitsBar`, `RevealedBar` (segment and bracket geometry for the 25,001–50,000 and floor 20,000 example, the text, the aria label, nothing revealed), status chips and decision chips (every row of the mapping, tone, accessible name), refusal cards with routes (buttons present for `requestLine` and `accessRequest`, absent when missing, hint text, `answerable` list, sealed card identical for different questions), the new-line form (Open versus Request label by `owns`, required reason and 200 limit, sealed topic rejected, answers validation, bits helper, submit payloads), and tighten-only approval (cannot untick below two, slider max, ask-first one-way, only changed fields sent).
- **Unit tests** for `lib/` (decisions, geometry, contrast of the theme, mentions, new-line validation, poller pause).
- **Server tests** for S1 to S10 next to the existing ones.
- **Leak scan** (`npm run test:leak`) stays green: the new client code holds no key names and imports nothing from `server/`.
- **Playwright smoke test** (required, own CI job) as described above.
- Browser review: after everything passes, every page is opened in a real browser at 1440×900 and screenshots go into the PR description (see task 18).

## Error handling

- A non-2xx response becomes `ApiError { code, message }`; forms show `message` next to the field or on top of the sheet. 403 `NOT_OWNER` and 400 `NOT_TIGHTENING` get plain-language text.
- A network failure keeps the last data and shows the slim retry note; no uncaught promise rejections.
- `GET /api/secrets`, requests and evidence are not fetched for viewers who own nothing (the pages say "Nothing to show: you don't own any secrets" in operator language).
- Empty states: Lines "No lines yet. Number, please?", Live calls "The switchboard is quiet.", Quarantine "The crypt is empty.", Audit "No tickets yet."

## Open items (assumptions to confirm)

1. **Owner approval of ask-first answers.** The feature text has the `Pending approval` chip but no screen for approving an answer. A card in Live calls gets **Approve** and **Decline** buttons only when `state.approvals` lists it for the viewer (route `POST /api/calls/:id/approval` exists). This is the one small addition beyond the feature text; it can be dropped.
2. **Slack member dropdown (S8)** needs a bot change and a manifest scope. If that is too much, the Settings mapping stays manual IDs only.
3. **Screenshots.** GitHub has no API to upload PR images, so the PNGs are committed to an orphan branch `screenshots/ui` (not into the PR diff) and embedded in the PR description by commit-pinned URL.
