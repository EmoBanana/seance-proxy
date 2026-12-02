# Implementation Plan

Part 1 (ledger) first, then part 2 (disclosure). Every property-test task is required (none is marked optional). Property tests use fast-check with `numRuns` of at least 200. Do not modify `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`.

## Part 1: ledger

- [x] 1. Set up the project skeleton
  - Create a Next.js (App Router) app with TypeScript strict, Tailwind CSS, Vitest, fast-check and zod, using npm and Node 20
  - Add placeholder pages only under `app/`
  - Add the npm scripts from `tech.md`: `dev`, `bot`, `dev:all`, `build`, `start`, `test`, `test:core`, `typecheck`, `check:pii`, `seed`, `reset`, `ollama:check` (scripts for later specs may be stubs that print a message and exit 0)
  - Configure Vitest so `test:core` runs `core/__tests__` and `test` runs everything
  - Keep `.env.example` and `.gitignore` consistent with `tech.md`
  - _Requirements: 24.1, 24.2, 24.3_

- [x] 2. Add the CI workflow
  - Create `.github/workflows/ci.yml` that runs on `pull_request` and on `push` to `main`
  - Use Node 20 with npm caching, then run `npm ci`, `npm run typecheck` and `npm test`
  - _Requirements: 36.1, 36.2_

- [x] 3. Define part 1 types in `core/types.ts`
  - `Jack`, `Line`, `Call`, `Answer`, `Ticket`, `Decision` (full decision list from `structure.md`) and `State`
  - `Line` fields: `id`, `from`, `to`, `topics`, `allowedAnswers`, `budgetMillibits`, `windowStart`, `windowDays` (7), `spentMillibits`, `askFirst`, `status` (`OPEN | DEAD | POSSESSED | CLOSED`), `expiresAt?`
  - Zod schema for allowed answers: 2 to 16 unique values matching UPPER_SNAKE with digits allowed (for example `QUOTE_RM12K`)
  - _Requirements: 25.1, 25.2, 35.3_

- [x] 4. Implement `core/bits.ts`
  - `costMillibits(allowedAnswers) = ceil(1000 * log2(n))` and a display helper that floors millibits to 2 decimals (1585 → "1.58")
  - Unit tests: n = 2 gives 1000, n = 3 gives 1585, display examples
  - _Requirements: 26.1, 26.2_

- [x] 4.1 Write property test for cost (P6)
  - **Property 6: Cost** is positive for n ≥ 2, strictly increasing with n, and exactly 1000 for n = 2
  - **Validates: Requirements 26.1, 26.2**

- [x] 5. Implement `core/audit.ts`
  - `appendTicket(chain, type, payload, at)` with `hash = SHA-256(prevHash + canonicalJson({seq, type, payload, at}))` (keys sorted recursively), and `verifyChain(chain)`
  - This is the only module that imports `node:crypto`; add a test that scans `core/` sources and fails if any other file imports it
  - _Requirements: 28.1, 28.2, 28.3_

- [x] 5.1 Write property test for the audit chain (P5)
  - **Property 5: Audit**: `verifyChain` holds after any sequence of appends; changing, removing or swapping a ticket makes it fail
  - **Validates: Requirements 10.1, 28.2**

- [x] 6. Create shared arbitraries in `core/__tests__/arbitraries.ts`
  - Jacks, lines, calls, allowed-answer sets, clocks, and operation sequences (open, call, answer, advance time)
  - _Requirements: 37.1_

- [x] 7. Implement `core/lines.ts` (part 1)
  - `openLine`, `closeLine`, `releaseLine` (clears DEAD or POSSESSED and starts a new window), `refillIfWindowElapsed(line, now)` (resets spend, reopens DEAD, leaves POSSESSED)
  - Unit tests for each function and for window boundaries (inputs are not mutated)
  - _Requirements: 9.1, 9.2, 27.1, 27.2_

- [x] 8. Implement `core/probes.ts`
  - `detectProbe(history, call, now)`: true when, counting the current call, the same caller made 3 or more calls on the same line and topic within 15 minutes and at least 2 contain a threshold phrase ("above", "over", "more than", "less than", "under", "at least", "below", "between") followed by a number or amount ("RM50k", "50,000", "RM 37.5k")
  - Unit tests for true and false cases, the 15-minute boundary, other callers, other lines and topics
  - _Requirements: 30.1, 30.2, 30.3_

- [x] 9. Implement `core/routing.ts` (part 1)
  - `routeCall(state, call, now)` returning `{ state, decision, lineId? }`: `NO_LINE`, `CLOSED`/`DEAD_LINE`/`POSSESSED`/expired, `TOPIC_BLOCKED`, probe → `POSSESSED` with a `POSSESSED` ticket, otherwise `CONNECT`
  - Append exactly one ticket per decision; apply `refillIfWindowElapsed` first
  - Unit tests for each decision and zero charge on refusals
  - _Requirements: 1.1, 2.1, 3.1, 4.1, 10.1_

- [x] 10. Implement `core/ledger.ts` (part 1)
  - `deliverAnswer(state, callId, value, now)` returning `{ state, decision, chargedMillibits }`: `DUPLICATE`, `REJECTED_VALUE`, budget breach → line DEAD and `DEAD_LINE`, otherwise charge `costMillibits` and return `DELIVERED`
  - One ticket per decision; unit tests for each branch
  - _Requirements: 5.1, 6.1, 7.1, 8.1, 10.1_

- [x] 11. Property tests for the ledger (P1 to P4, P7)
- [x] 11.1 Write property test for the budget (P1)
  - **Property 1: Budget**: for any sequence of open, call, answer and clock-advance operations, `spentMillibits ≤ budgetMillibits` within a window
  - **Validates: Requirements 6.1, 7.1, 9.1**

- [x] 11.2 Write property test for allowed answers (P2)
  - **Property 2: Allowed answers**: every delivered value is one of the line's allowed answers
  - **Validates: Requirements 5.1, 7.1**

- [x] 11.3 Write property test for closed lines (P3)
  - **Property 3: Closed lines**: CLOSED, DEAD, POSSESSED and expired lines never deliver and never charge (extended with REQUESTED in task 25.4)
  - **Validates: Requirements 3.1**

- [x] 11.4 Write property test for idempotency (P4)
  - **Property 4: Idempotency**: answering the same call twice charges once
  - **Validates: Requirements 8.1**

- [x] 11.5 Write property test for deny by default (P7)
  - **Property 7: Deny by default**: with no lines, every call is refused and the total charge is 0
  - **Validates: Requirements 1.1**

- [x] 12. Implement `scripts/check-pii.mjs`
  - Scan `data/`, `vaults/` and `db/` (skip missing folders); exit 1 on a MyKad-like number (`\d{6}-\d{2}-\d{4}`), a Malaysian phone number, an email not ending in `@example.com`, or a 16-digit number; print file and line
  - Unit tests run the script against a temporary directory with clean and offending files (do not add offending files to the repo folders)
  - Run it on the repo; it must exit 0 without editing the protected folders
  - _Requirements: 29.1, 29.2, 24.3_

- [x] 13. Checkpoint, part 1
  - Run `npm run test:core` and `npm run typecheck`; ensure all pass, and ask the user if questions arise

## Part 2: disclosure

- [x] 14. Extend `core/types.ts` for part 2
  - `Jack.owners?`; `REQUESTED` status; `requestedBy?`, `reason?` (≤ 200 chars), `approvedBy?`, `approvedAt?`
  - `Secret` with a validity check (`hi - lo + 1 >= floor > 0`), `Knowledge`, `ParsedQuestion` (`threshold`, `computed`, `documents`, `none`, `sealed`), `Call.parsed?`, `Ticket.evidence?`, `Ticket.reasons?`
  - `State` gains `secrets`, `knowledge`, `cache`, `sealed: { everyone, byJack }`; confirm the new decisions are present; confirm digits are allowed in allowed answers
  - Update existing tests and code so part 1 still compiles and passes
  - _Requirements: 25.2, 25.3, 25.4_

- [x] 15. Implement `core/sealed.ts`
  - `isSealed(text, sealed, target)`: lowercase, strip punctuation, prefix match on words, consecutive-word match for multi-word terms, check `everyone` and the target's list
  - Export the constant reply `"Can neither confirm nor deny."`
  - Unit tests: "breach" matches "breached", multi-word terms, other jack's list does not apply
  - _Requirements: 11.1, 32.1, 32.2, 32.3, 32.4_

- [x] 16. Implement `core/auditor.ts`
  - `knowledgeFor(state, secretKey, version)`, `audit(knowledge, x, floor)` (no true value argument), `learn(knowledge, x, isYes)`, `revealedMillibits(secret, knowledge)`, `reseal(state, key, actor, now)` (owner only, appends a `RESEALED` ticket)
  - Unit tests: boundaries `x <= lo`, `x > hi`, both floor edges; revealed bits for 0–120,000 with floor 20,000 reach 2.58 maximum
  - _Requirements: 15.1, 16.1, 18.1, 23.1, 33.1, 33.2, 33.3, 33.4, 33.5, 33.6, 33.7_

- [x] 17. Implement `core/cache.ts`
  - Per-line `cacheKey → value`, `getCached`, `putCached`, cleared when the window resets (call from `refillIfWindowElapsed` and `releaseLine`)
  - Unit tests for hit, miss on other key, and clear on window reset
  - _Requirements: 19.1_

- [x] 18. Extend `core/lines.ts` with owner consent
  - `requestLine` (only `draft.from`, creates `REQUESTED`), `approveLine` (target or owner; changes may only tighten; sets `OPEN`, `approvedBy`, `approvedAt`, fresh window), `declineLine` (→ `CLOSED`)
  - `openLine` now requires the actor to be the target or one of its owners
  - Requesting, approving or opening a line whose topics contain a sealed term fails
  - All refusals leave the state unchanged; unit tests for each rule
  - _Requirements: 13.1, 14.1, 27.3, 31.1, 31.2, 31.3, 31.4, 31.5_

- [x] 19. Amend `core/routing.ts`: `routeCall` and `precheck`
  - Implement the nine steps in the order from requirement 34; `REPEAT` and `ALREADY_KNOWN` are final (call recorded as answered, charge 0); probe detection counts only calls that reached steps 6 or 7; one ticket per decision
  - Export `precheck(state, call, now)`: steps 1 and 2 only, returning the refusal with its ticket or `CONTINUE` with no ticket
  - Unit tests for each step and for the order
  - _Requirements: 11.1, 12.1, 15.1, 16.1, 19.1, 20.1, 21.1, 30.4, 34.1, 34.2, 34.3, 34.4_

- [x] 20. Amend `core/ledger.ts`: `deliverAnswer`
  - For thresholds, map the value through `yes`, `no`, `negate` and call `learn`; any other value leaves knowledge unchanged; write the cache; store `evidence` on the ticket
  - Unit tests for yes, no, negated and unmapped values; knowledge shared across lines and callers
  - _Requirements: 17.1, 18.1, 34.5, 34.6_

- [x] 21. Implement `core/views.ts`
  - `ticketForViewer(ticket, viewer, state)`: include `evidence` only for the target jack, its owners or `admin`; everyone else gets decision, value, bits and reasons
  - Unit tests for each viewer type
  - _Requirements: 22.1_

- [x] 22. Extend `core/__tests__/arbitraries.ts` for part 2
  - Secret arbitrary (valid range, floor, true value in range), knowledge arbitrary, threshold-question arbitrary (including `negate`), multi-caller operation sequences with approvals and clock advances
  - _Requirements: 37.1_

- [x] 23. Write the worked example as a unit test
  - Secret `finops.q4.tools.remaining_rm`, range 0–120,000, floor 20,000, true value 37,400; five steps: Ben NO (0–50,000), Ben YES (25,001–50,000, 2.26 of 2.58 bits), Ben `REFUSE_FLOOR` plus probe → `POSSESSED` with reasons FLOOR and PROBE, Ana `REFUSED_FLOOR` with no probe, Ana `ALREADY_KNOWN` NO at 0 bits
  - _Requirements: 15.1, 16.1, 17.1, 21.1, 33.6, 37.2_

- [x] 24. Part 2 integration check
  - Run `npm run test:core` and `npm run typecheck`; ensure all pass before property tests

- [x] 25. Property tests for disclosure (P8 to P13) and P3 update
- [x] 25.1 Write property test for the floor (P8)
  - **Property 8: Floor**: for any declared secret, any true value in range and any interleaving of threshold questions from any callers on any approved lines (with clock advances and window resets), knowledge always contains the true value and never holds fewer values than the floor
  - **Validates: Requirements 15.1, 16.1, 17.1, 33.3, 33.4**

- [x] 25.2 Write property test that refusals don't peek (P9)
  - **Property 9: Refusals don't peek**: for any question history and any two true values (same data version) that would have produced the same answers so far, the decision on the next question (`CONNECT`, `ALREADY_KNOWN`, `REFUSED_FLOOR`, `POSSESSED`) is identical; run the full `routeCall` path once per value
  - **Validates: Requirements 15.1, 16.1, 21.1, 35.4**

- [x] 25.3 Write property test for neither confirm nor deny (P10)
  - **Property 10: Neither confirm nor deny**: a sealed question (by keyword or by parser) gets the same decision, reply and zero charge whatever the lines, budgets, knowledge and true values
  - **Validates: Requirements 11.1, 32.4**

- [x] 25.4 Write property test for owner consent (P11) and extend P3
  - **Property 11: Owner consent**: nothing is delivered on a line the target (or one of its owners) has not opened or approved; approval or opening by anyone else leaves the state unchanged; no line ever holds a sealed topic
  - Extend P3 so `REQUESTED` lines join the lines that never deliver
  - **Validates: Requirements 3.1, 12.1, 13.1, 14.1**

- [x] 25.5 Write property test that repeats are free (P12)
  - **Property 12: Repeats are free**: the same parsed question on the same line, in the same window and data version, returns the same value, charges 0 and never counts towards the probe detector
  - **Validates: Requirements 19.1, 30.4**

- [x] 25.6 Write property test that receipts stay with the owner (P13)
  - **Property 13: Receipts stay with the owner**: `ticketForViewer` never returns evidence to anyone but the target, its owners or admin
  - **Validates: Requirements 22.1**

- [x] 26. Final checkpoint
  - Run `npm run test:core` and `npm run typecheck` (and `npm run check:pii`); fix any failures; confirm P1 to P13 all pass and `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` are unchanged (`git status`)
  - _Requirements: 24.3, 35.1, 35.2, 35.3, 37.1_
