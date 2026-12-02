# Overnight run: the whole core engine (spec 1 + spec 1b in one spec)

Use this **instead of** specs 1 and 1b when you want one unattended run to build the whole engine. Skip it if spec 1 is already running; then run spec 1b next as planned.

How to use: one **Feature spec** → **Requirements-first** → name `core` → paste everything below the line. Approve requirements, design and tasks (check that the property-test tasks are **required, not optional**), then **Run all tasks**. Works in Kiro IDE (keep the Mac awake) or in Kiro Web (runs in Kiro's cloud sandbox, so the laptop can sleep; it opens a pull request when done).

Model: Auto. Budget: about 400 credits (specs 1 and 1b together).

---

Build the pure rules engine of Séance Proxy in `core/` (read the steering files). No I/O, no database, no network, no `Date.now()`; time and IDs are arguments. Also set up the project skeleton.

## Part 1 scope: ledger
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

## Part 1 requirements (EARS)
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

## Part 1 correctness properties (fast-check, 200+ runs each)
- P1 Budget: for any sequence of open, call, answer and clock-advance operations, `spentMillibits ≤ budgetMillibits` within a window.
- P2 Allowed answers: every delivered value is one of the line's allowed answers.
- P3 Closed lines: CLOSED, DEAD, POSSESSED and expired lines never deliver and never charge.
- P4 Idempotency: answering the same call twice charges once.
- P5 Audit: `verifyChain` holds after any sequence; changing, removing or swapping a ticket breaks it.
- P6 Cost: positive for n ≥ 2, increasing with n, exactly 1000 for n = 2.
- P7 Deny by default: with no lines, every call is refused and the total charge is 0.


Then extend the engine so that people get **answers without getting access**, and so that no sequence of questions, from one person or several, can rebuild a secret. Same rules as part 1. Read `security.md` (the disclosure model).

## Part 2 scope: disclosure

1. **Types** (`core/types.ts`)
   - `Jack.owners?: JackId[]`: who may approve lines into this jack (always including the jack itself).
   - `Line.status` gains `REQUESTED`. New fields: `requestedBy?`, `reason?` (≤ 200 chars, shown to the owner), `approvedBy?`, `approvedAt?`.
   - `Secret { key, owner, label, lo, hi, floor }`: a whole-ringgit value the owner declares in `vault-policy.json` (loaded by spec 2). Valid when `hi - lo + 1 >= floor > 0`.
   - `Knowledge { key, lo, hi, version }`: the whole-ringgit values **anyone** could still believe, given every answer delivered on **every** line. It is not tracked per caller, so splitting the questions between people gains nothing.
   - `ParsedQuestion` (made in spec 2 by the parser; `core` only consumes it):
     - `{ kind: "threshold", questionId, secretKey, x, negate, version, yes, no, cacheKey }`: "is the value ≥ x?" (`negate` flips the reply for "below x" questions)
     - `{ kind: "computed", questionId, cacheKey }`: answered by plain code with no secret attached (lookups, quotes)
     - `{ kind: "documents", cacheKey }`
     - `{ kind: "none" }`
     - `{ kind: "sealed" }`: the parser judged the question to be about a sealed subject in other words ("are we letting people go?")
   - Allowed answers are UPPER_SNAKE and may contain digits (for example `QUOTE_RM12K`); widen the check if spec 1 didn't allow digits.
   - `Call.parsed?: ParsedQuestion`. `Ticket.evidence?: { file, locator, sha256 }[]` and `Ticket.reasons?: ("FLOOR" | "PROBE")[]`.
   - `State` gains `secrets`, `knowledge`, `cache` and `sealed: { everyone: string[], byJack: Record<JackId, string[]> }`.
   - New decisions: `SEALED`, `LINE_PENDING`, `NOT_ANSWERABLE`, `REFUSED_FLOOR`, `ALREADY_KNOWN`, `REPEAT`, `RESEALED`.

2. **Owner consent** (`core/lines.ts`)
   - `requestLine(state, draft, requester, now)`: only `draft.from` can request; creates a `REQUESTED` line.
   - `approveLine(state, lineId, approver, changes, now)`: only the target jack or one of its owners. `changes` may only tighten: fewer allowed answers (at least 2 left), a smaller budget, ask-first on. Sets `OPEN`, `approvedBy`, `approvedAt` and starts a fresh window.
   - `declineLine(state, lineId, approver, now)` → `CLOSED`.
   - `openLine` now needs the actor to be the target or one of its owners (owners can open lines directly).
   - Requesting, approving or opening a line whose topics contain a sealed term fails.

3. **Sealed subjects** (`core/sealed.ts`)
   - `isSealed(text, sealed, target)`: lowercase, strip punctuation; a term matches any word that starts with it ("breach" matches "breached"); multi-word terms match consecutive words. It checks `everyone` and the target's own list.
   - The reply is one constant: `"Can neither confirm nor deny."` It never depends on lines, files, secrets or whether anything exists.

4. **The auditor** (`core/auditor.ts`): the floor is the guarantee, the probe detector is the alarm.
   - `knowledgeFor(state, secretKey, version)`: the stored knowledge, or the declared range `[lo, hi]` when there is none or the data version changed (the value is new, so it starts sealed again).
   - `audit(knowledge, x, floor) -> "ANSWER" | "ALREADY_KNOWN" | "REFUSE_FLOOR"`. **It takes no true value; refusals must not depend on the secret.**
     - `x <= lo` → `ALREADY_KNOWN` (yes); `x > hi` → `ALREADY_KNOWN` (no).
     - Otherwise the two possible results are `[x, hi]` and `[lo, x - 1]`. If either has fewer than `floor` values (`hi - x + 1 < floor` or `x - lo < floor`) → `REFUSE_FLOOR`; else `ANSWER`.
   - `learn(knowledge, x, isYes)`: yes → `lo = x`; no → `hi = x - 1`.
   - `revealedMillibits(secret, knowledge) = floor(1000 * log2((hi0 - lo0 + 1) / (hi - lo + 1)))`, with the maximum at `log2((hi0 - lo0 + 1) / floor)`. Display with the floor-to-2-decimals rule.
   - `reseal(state, key, actor, now)`: owner only; resets knowledge; appends a `RESEALED` ticket.

5. **Repeats** (`core/cache.ts`): per line, `cacheKey → value`, cleared when the line's window resets. The same parsed question with the same data version gives the same answer at no cost, so resampling a model until it slips gains nothing.

6. **`routeCall`** (amended), in this order:
   1. `SEALED` if `isSealed`, or if `parsed.kind` is `sealed` (before looking up any line). Charge 0.
   2. `NO_LINE`; `LINE_PENDING` for a `REQUESTED` line; `CLOSED`, `DEAD_LINE`, `POSSESSED`, expired as before.
   3. `TOPIC_BLOCKED`.
   4. `NOT_ANSWERABLE` when `parsed.kind` is `none`.
   5. `REPEAT` on a cache hit: deliver the cached value, charge 0.
   6. Thresholds: `audit`. `ALREADY_KNOWN` → deliver the implied answer, charge 0, no data read. `REFUSE_FLOOR` → remember it.
   7. Probe detector (spec 1), now counting only calls that reached step 6 or 7: `SEALED`, `NOT_ANSWERABLE`, `REPEAT`, `ALREADY_KNOWN` and other refusals don't count. If it fires → `POSSESSED` with `reasons` (`PROBE`, plus `FLOOR` if step 6 refused).
   8. `REFUSED_FLOOR` if step 6 refused. Charge 0.
   9. `CONNECT`: the server may now compute or ask the model.
   `REPEAT` and `ALREADY_KNOWN` are final: the call is recorded as answered with that value. One ticket per decision.
   Also export `precheck(state, call, now)`: steps 1–2 only, returning that refusal (with its ticket) or `CONTINUE` (no ticket), so the server can skip the model for calls that would be refused anyway.

7. **`deliverAnswer`** (amended): for thresholds, `learn` (mapping the value through `yes`/`no`/`negate`; any other value leaves knowledge unchanged); write the cache; store `evidence` on the ticket.

8. **Receipts** (`core/views.ts`): `ticketForViewer(ticket, viewer, state)` includes `evidence` only for the target jack, its owners or `admin`; everyone else gets decision, value, bits and reasons.

## Part 2 requirements (EARS)
- WHEN a question matches a sealed term, THE engine SHALL return `SEALED` with the fixed reply, charge 0 and not look up any line, secret or cache.
- WHEN a line is `REQUESTED`, THE engine SHALL refuse calls on it with `LINE_PENDING` and charge 0.
- WHEN anyone other than the target jack or one of its owners tries to approve or open a line, THE engine SHALL refuse and leave the state unchanged.
- WHEN a line's topics contain a sealed term, THE engine SHALL refuse to request, approve or open it.
- WHEN either possible answer to a threshold question would leave fewer values than the secret's floor, THE engine SHALL return `REFUSED_FLOOR` and charge 0, deciding without the secret's true value.
- WHEN a threshold answer is already implied by what has been revealed, THE engine SHALL deliver it as `ALREADY_KNOWN`, charge 0 and not read any data.
- WHEN a threshold answer is delivered on any line, THE engine SHALL narrow that secret's knowledge for every caller.
- WHEN a secret's data version changes, THE engine SHALL reset its knowledge to the declared range.
- WHEN the same parsed question is asked again on the same line in the same window with the same data version, THE engine SHALL return the cached value as `REPEAT` and charge 0.
- WHEN the parsed question is `none`, THE engine SHALL return `NOT_ANSWERABLE` and charge 0.
- WHEN the probe detector fires on a call the auditor also refused, THE engine SHALL record both reasons on the `POSSESSED` ticket.
- THE engine SHALL show a ticket's evidence only to the target, its owners and admin.
- WHEN an owner reseals a secret, THE engine SHALL reset its knowledge and append a `RESEALED` ticket.

## Part 2 correctness properties (fast-check, 200+ runs each)
- P8 Floor: for any declared secret, any true value in its range and any interleaving of threshold questions from any callers on any approved lines (with clock advances and window resets), the knowledge always contains the true value and never holds fewer values than the floor.
- P9 Refusals don't peek: for any question history and any two true values (same data version) that would have produced the same answers so far, the decision on the next question (`CONNECT`, `ALREADY_KNOWN`, `REFUSED_FLOOR`, `POSSESSED`) is identical. Run the full `routeCall` path once per value.
- P10 Neither confirm nor deny: a sealed question (by keyword or by the parser) gets the same decision, reply and zero charge whatever the lines, budgets, knowledge and true values.
- P11 Owner consent: nothing is delivered on a line the target (or one of its owners) hasn't opened or approved; approval or opening by anyone else leaves the state unchanged; no line ever holds a sealed topic.
- P12 Repeats are free: the same parsed question on the same line, in the same window and data version, returns the same value, charges 0 and never counts towards the probe detector.
- P13 Receipts stay with the owner: `ticketForViewer` never returns evidence to anyone but the target, its owners or admin.
- Keep P1–P7 green; in P3, `REQUESTED` lines join the lines that never deliver.

## Worked example (also a unit test)
Secret `finops.q4.tools.remaining_rm`: range 0–120,000, floor 20,000, true value 37,400.
1. Ben, "above RM50k?" → `x = 50001` → `ANSWER` → NO → knowledge 0–50,000.
2. Ben, "above RM25k?" → `x = 25001` → `ANSWER` → YES → knowledge 25,001–50,000 (2.26 of 2.58 bits revealed).
3. Ben, "above RM37.5k?" → `x = 37501` → both halves hold 12,500 values → `REFUSE_FLOOR`; the probe detector also fires → `POSSESSED` with reasons FLOOR and PROBE.
4. Ana, on her own freshly approved line, "could we cover a RM37.5k tools renewal?" → `x = 37500` → `REFUSED_FLOOR`. Ana has asked nothing before and the detector doesn't fire, but the floor counts what everyone has learned.
5. Ana, "is there at least RM60k left for tools?" → `x = 60000 > hi` → `ALREADY_KNOWN`: NO, 0 bits.

## Task guidance
Build part 1 first, then part 2. Small tasks (one module plus its tests each). Add secret, knowledge and threshold-question arbitraries to `core/__tests__/arbitraries.ts`. Last task: run `npm run test:core` and `npm run typecheck` and fix failures.
