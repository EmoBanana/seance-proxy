# Spec 1: ledger (the rules engine)

How to use: in Kiro, new **Feature spec** → **Requirements-first** → name `ledger` → paste everything below the line. Review each phase, make sure the property-test tasks are **required, not optional**, then **Run all tasks**. You can start it before bed; the hooks keep re-running the tests.

Model: Auto. Budget: about 250 credits.

---

Build the pure rules engine of Séance Proxy in `core/` (read the steering files). No I/O, no database, no network, no `Date.now()`; time and IDs are arguments. Also set up the project skeleton.

## Scope
1. **Skeleton**: Next.js (App Router) + TypeScript strict + Tailwind + Vitest + fast-check + zod, with the npm scripts from `tech.md`. Placeholder pages only; UI comes later.
2. `core/types.ts`: `Jack` (`id` like `@wenn`, `name`, `kind: person | team`), `Line`, `Call`, `Answer`, `Ticket`, `Decision`, `State`.
   - `Line`: `id`, `from`, `to`, `topics: string[]`, `allowedAnswers: string[]` (2 to 16 unique UPPER_SNAKE values), `budgetMillibits`, `windowStart`, `windowDays` (7), `spentMillibits`, `askFirst`, `status: OPEN | DEAD | POSSESSED | CLOSED`, `expiresAt?`.
3. `core/bits.ts`: `costMillibits(allowedAnswers) = ceil(1000 * log2(n))`.
4. `core/lines.ts`: `openLine`, `closeLine`, `releaseLine` (clears DEAD/POSSESSED, starts a new window), `refillIfWindowElapsed(line, now)`.
5. `core/routing.ts`: `routeCall(state, call, now) -> { decision, lineId? }`.
6. `core/ledger.ts`: `deliverAnswer(state, callId, value, now) -> { state, decision, chargedMillibits }`.
7. `core/probes.ts`: `detectProbe(history, call, now) -> boolean`. Flag when, counting the current call, the same caller has made 3 or more calls on the same line and topic within 15 minutes and at least 2 of them contain a threshold phrase ("above", "over", "more than", "less than", "under", "at least", "below", "between") followed by a number or amount (for example "RM50k", "50,000", "RM 37.5k").
8. `core/audit.ts`: `appendTicket(chain, type, payload, at)` and `verifyChain(chain) -> boolean`; each hash = SHA-256 of previous hash + canonical JSON of `{seq, type, payload, at}`. Only this module may import `node:crypto`.
9. `scripts/check-pii.mjs`: scan `data/`, `vaults/`, `db/`; exit 1 on a MyKad-like number (`\d{6}-\d{2}-\d{4}`), a Malaysian phone number, an email not ending in `@example.com`, or a 16-digit number; print file and line.

## Requirements (EARS)
- WHEN a call arrives and there is no line from the caller to the target, THE engine SHALL return `NO_LINE` and charge 0.
- WHEN the call's topic is not one of the line's topics, THE engine SHALL return `TOPIC_BLOCKED` and charge 0.
- WHEN a line is CLOSED, DEAD, POSSESSED or expired, THE engine SHALL refuse with that status and charge 0.
- WHEN the probe detector flags a call, THE engine SHALL set the line to POSSESSED, refuse the call and append a `POSSESSED` ticket.
- WHEN an answer is not exactly one of the line's allowed answers, THE engine SHALL return `REJECTED_VALUE`, deliver nothing and charge 0.
- WHEN delivering would make `spentMillibits` exceed `budgetMillibits` in the current window, THE engine SHALL deliver nothing, set the line to DEAD and return `DEAD_LINE`.
- WHEN an answer is delivered, THE engine SHALL add `costMillibits(allowedAnswers)` to `spentMillibits` and return `DELIVERED`.
- IF the same call is answered more than once, THEN THE engine SHALL return `DUPLICATE` and charge nothing.
- WHEN the window has elapsed, THE engine SHALL reset `spentMillibits` and reopen a DEAD line; a POSSESSED line stays POSSESSED until released.
- THE engine SHALL append exactly one ticket per routing or delivery decision.

## Correctness properties (fast-check, 200+ runs each)
- P1 Budget: for any sequence of open, call, answer and clock-advance operations, `spentMillibits ≤ budgetMillibits` within a window.
- P2 Allowed answers: every delivered value is one of the line's allowed answers.
- P3 Closed lines: CLOSED, DEAD, POSSESSED and expired lines never deliver and never charge.
- P4 Idempotency: answering the same call twice charges once.
- P5 Audit: `verifyChain` holds after any sequence; changing, removing or swapping a ticket breaks it.
- P6 Cost: positive for n ≥ 2, increasing with n, exactly 1000 for n = 2.
- P7 Deny by default: with no lines, every call is refused and the total charge is 0.

## Task guidance
Small tasks (one module + tests each). Shared arbitraries in `core/__tests__/arbitraries.ts`. Last task: run `npm run test:core` and `npm run typecheck` and fix failures.
