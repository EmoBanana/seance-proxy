# Requirements Document

## Introduction

Séance Proxy is a switchboard that gives people answers without giving them access. This feature builds its pure rules engine in `core/` and the project skeleton around it, in two parts:

- **Part 1, ledger**: lines, routing, bit budgets, idempotent delivery, probe detection and a hash-chained audit log.
- **Part 2, disclosure**: owner consent, sealed subjects, per-secret floors and shared knowledge, repeat caching and owner-only receipts.

The engine does no I/O, no database access, no network calls and never reads the clock: time and IDs are arguments. It never mutates its inputs. Part 1 is built before part 2. Source: `prompts/overnight-core.md`, following the steering files `product.md`, `tech.md`, `structure.md`, `security.md` and `style.md`.

### Glossary

- **Engine**: the pure TypeScript rules engine in `core/`.
- **Jack**: a person or team that can ask or answer (`id` like `@wenn`, `kind: person | team`). Its owners are the jacks that may approve lines into it, always including itself.
- **Line**: permission for one jack to ask another about given topics, restricted to a set of allowed answers and a weekly budget.
- **Call**: one question from a caller to a target jack on a topic.
- **Allowed answers**: the only values that can come back on a line (2 to 16 unique UPPER_SNAKE values, digits allowed).
- **Millibits**: integer unit of budget. The cost of one answer is `ceil(1000 * log2(n))` for `n` allowed answers.
- **Window**: the 7-day period over which a line's budget applies.
- **Ticket**: one hash-chained audit record per decision.
- **Secret**: a whole-ringgit value declared by its owner with a range `[lo, hi]` and a floor.
- **Floor**: the smallest number of values that may remain possible for a secret.
- **Knowledge**: the interval of values anyone could still believe for a secret, given every answer delivered on every line. It is not tracked per caller.
- **Threshold question**: a parsed question of the form "is the value ≥ x?".
- **Sealed subject**: a topic (layoffs, breaches, salaries) that always gets the fixed reply `Can neither confirm nor deny.`
- **Probe detector**: the alarm that flags narrowing sequences of questions. The floor is the guarantee.
- **Data version**: a string supplied by the server that changes when a secret's underlying data changes. The Engine only compares it.

## Requirements

### Requirement 1: No line, no answer

**User Story:** As a data owner, I want calls with no line to be refused at no cost, so that nothing crosses a wall by default.

#### Acceptance Criteria

1. WHEN a call arrives and there is no line from the caller to the target, THE Engine SHALL return `NO_LINE` and charge 0.

### Requirement 2: Topic restriction

**User Story:** As a data owner, I want a line to answer only the topics I listed, so that a line cannot be used for other questions.

#### Acceptance Criteria

1. WHEN the call's topic is not one of the line's topics, THE Engine SHALL return `TOPIC_BLOCKED` and charge 0.

### Requirement 3: Unusable lines refuse

**User Story:** As a data owner, I want closed, dead, possessed and expired lines to deliver nothing, so that a stopped line stays stopped.

#### Acceptance Criteria

1. WHEN a line is CLOSED, DEAD, POSSESSED or expired, THE Engine SHALL refuse the call with that status and charge 0.

### Requirement 4: Probe quarantine

**User Story:** As a data owner, I want a line that is being used to narrow in on a secret to be quarantined, so that I am alerted and can decide whether to release it.

#### Acceptance Criteria

1. WHEN the probe detector flags a call, THE Engine SHALL set the line to POSSESSED, refuse the call and append a `POSSESSED` ticket.

### Requirement 5: Exact allowed answers only

**User Story:** As a data owner, I want only values I listed to cross a line, so that free text never leaks.

#### Acceptance Criteria

1. WHEN an answer is not exactly one of the line's allowed answers, THE Engine SHALL return `REJECTED_VALUE`, deliver nothing and charge 0.

### Requirement 6: Hard budget

**User Story:** As a data owner, I want the weekly budget to be a hard limit, so that a line cannot reveal more than I agreed.

#### Acceptance Criteria

1. WHEN delivering would make `spentMillibits` exceed `budgetMillibits` in the current window, THE Engine SHALL deliver nothing, set the line to DEAD and return `DEAD_LINE`.

### Requirement 7: Charging on delivery

**User Story:** As a data owner, I want each delivered answer charged at its information cost, so that the budget measures what was revealed.

#### Acceptance Criteria

1. WHEN an answer is delivered, THE Engine SHALL add `costMillibits(allowedAnswers)` to `spentMillibits` and return `DELIVERED`.

### Requirement 8: Idempotent answers

**User Story:** As an operator, I want retries to be harmless, so that nobody is charged or answered twice.

#### Acceptance Criteria

1. IF the same call is answered more than once, THEN THE Engine SHALL return `DUPLICATE` and charge nothing.

### Requirement 9: Window refill

**User Story:** As a data owner, I want budgets to refill weekly but possessed lines to stay quarantined, so that a refill never undoes a safety stop.

#### Acceptance Criteria

1. WHEN the window has elapsed, THE Engine SHALL reset `spentMillibits` and reopen a DEAD line.
2. WHILE a line is POSSESSED, THE Engine SHALL keep it POSSESSED after the window elapses until it is released.

### Requirement 10: One ticket per decision

**User Story:** As an auditor, I want exactly one ticket per decision, so that the log is complete and unambiguous.

#### Acceptance Criteria

1. THE Engine SHALL append exactly one ticket per routing or delivery decision.

### Requirement 11: Sealed subjects

**User Story:** As a data owner, I want sealed subjects to get one fixed reply, so that no answer confirms or denies that anything exists.

#### Acceptance Criteria

1. WHEN a question matches a sealed term, THE Engine SHALL return `SEALED` with the fixed reply, charge 0 and not look up any line, secret or cache.

### Requirement 12: Pending lines

**User Story:** As an asker, I want to know my requested line is waiting for approval, so that I know the refusal is temporary.

#### Acceptance Criteria

1. WHEN a line is `REQUESTED`, THE Engine SHALL refuse calls on it with `LINE_PENDING` and charge 0.

### Requirement 13: Owner-only approval and opening

**User Story:** As a data owner, I want only me or my co-owners to open or approve lines into my jack, so that askers cannot grant themselves access.

#### Acceptance Criteria

1. WHEN anyone other than the target jack or one of its owners tries to approve or open a line, THE Engine SHALL refuse and leave the state unchanged.

### Requirement 14: No sealed topics on lines

**User Story:** As a data owner, I want lines to be unable to carry sealed topics, so that a sealed subject can never be routed.

#### Acceptance Criteria

1. WHEN a line's topics contain a sealed term, THE Engine SHALL refuse to request, approve or open it.

### Requirement 15: Floor refusal

**User Story:** As a data owner, I want a question refused when either answer would leave too few possible values, so that a secret can never be pinned tighter than its floor.

#### Acceptance Criteria

1. WHEN either possible answer to a threshold question would leave fewer values than the secret's floor, THE Engine SHALL return `REFUSED_FLOOR` and charge 0, deciding without the secret's true value.

### Requirement 16: Already known

**User Story:** As an asker, I want questions whose answer is already implied to be answered free, so that I am not charged for no new information.

#### Acceptance Criteria

1. WHEN a threshold answer is already implied by what has been revealed, THE Engine SHALL deliver it as `ALREADY_KNOWN`, charge 0 and not read any data.

### Requirement 17: Shared knowledge

**User Story:** As a data owner, I want what one person learns to count against everyone, so that splitting questions between people gains nothing.

#### Acceptance Criteria

1. WHEN a threshold answer is delivered on any line, THE Engine SHALL narrow that secret's knowledge for every caller.

### Requirement 18: Data version reset

**User Story:** As a data owner, I want a changed value to start sealed again, so that old answers do not constrain or expose the new value.

#### Acceptance Criteria

1. WHEN a secret's data version changes, THE Engine SHALL reset its knowledge to the declared range.

### Requirement 19: Free repeats

**User Story:** As a data owner, I want a repeated question to return the same answer at no cost, so that resampling a model until it slips gains nothing.

#### Acceptance Criteria

1. WHEN the same parsed question is asked again on the same line in the same window with the same data version, THE Engine SHALL return the cached value as `REPEAT` and charge 0.

### Requirement 20: Unanswerable questions

**User Story:** As an asker, I want a clear refusal when my question maps to nothing the owner answers, so that I can request a line or access instead.

#### Acceptance Criteria

1. WHEN the parsed question is `none`, THE Engine SHALL return `NOT_ANSWERABLE` and charge 0.

### Requirement 21: Probe and floor reasons

**User Story:** As a data owner, I want to see why a line was possessed, so that I can judge whether to release it.

#### Acceptance Criteria

1. WHEN the probe detector fires on a call the auditor also refused, THE Engine SHALL record both reasons on the `POSSESSED` ticket.

### Requirement 22: Evidence visibility

**User Story:** As a data owner, I want evidence of where an answer came from to stay with me, so that it does not leak to askers.

#### Acceptance Criteria

1. THE Engine SHALL show a ticket's evidence only to the target, its owners and admin.

### Requirement 23: Reseal

**User Story:** As a data owner, I want to reseal a secret, so that I can restart protection after a change I know about.

#### Acceptance Criteria

1. WHEN an owner reseals a secret, THE Engine SHALL reset its knowledge and append a `RESEALED` ticket.

### Requirement 24: Project skeleton

**User Story:** As a developer, I want a working project skeleton, so that later specs can add UI, server and bot code.

#### Acceptance Criteria

1. THE project SHALL be a Next.js (App Router) application in TypeScript strict mode with Tailwind CSS, Vitest, fast-check and zod, with placeholder pages only.
2. THE project SHALL define the npm scripts `dev`, `bot`, `dev:all`, `build`, `start`, `test`, `test:core`, `typecheck`, `check:pii`, `seed`, `reset` and `ollama:check` as listed in `tech.md`.
3. THE project SHALL keep `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` unchanged.

### Requirement 25: Types

**User Story:** As a developer, I want one set of engine types, so that every module agrees on the data model.

#### Acceptance Criteria

1. THE Engine SHALL define in `core/types.ts` `Jack`, `Line`, `Call`, `Answer`, `Ticket`, `Decision` and `State`, with the `Line` fields and statuses from part 1.
2. THE Engine SHALL accept allowed answers that are 2 to 16 unique UPPER_SNAKE values and SHALL allow digits (for example `QUOTE_RM12K`).
3. THE Engine SHALL extend the types for part 2 with `Jack.owners`, the `REQUESTED` status, `requestedBy`, `reason` (at most 200 characters), `approvedBy`, `approvedAt`, `Secret`, `Knowledge`, `ParsedQuestion` (`threshold`, `computed`, `documents`, `none`, `sealed`), `Call.parsed`, `Ticket.evidence`, `Ticket.reasons`, the `State` fields `secrets`, `knowledge`, `cache` and `sealed`, and the new decisions.
4. THE Engine SHALL treat a `Secret` as valid only when `hi - lo + 1 >= floor > 0`.

### Requirement 26: Answer cost

**User Story:** As a data owner, I want a predictable cost per answer, so that budgets are meaningful.

#### Acceptance Criteria

1. THE Engine SHALL compute `costMillibits(allowedAnswers)` as `ceil(1000 * log2(n))`.
2. THE Engine SHALL return exactly 1000 for 2 allowed answers.

### Requirement 27: Line lifecycle

**User Story:** As a data owner, I want to open, close and release lines and have budgets refill, so that I control each line's life.

#### Acceptance Criteria

1. THE Engine SHALL provide `openLine`, `closeLine`, `releaseLine` and `refillIfWindowElapsed(line, now)`.
2. WHEN a line is released, THE Engine SHALL clear its DEAD or POSSESSED status and start a new window.
3. WHEN anyone other than the target jack or one of its owners calls `openLine`, THE Engine SHALL refuse and leave the state unchanged.

### Requirement 28: Audit chain

**User Story:** As an auditor, I want tampering with the log to be detectable, so that I can trust the tickets.

#### Acceptance Criteria

1. THE Engine SHALL compute each ticket hash as the SHA-256 of the previous hash and the canonical JSON of `{seq, type, payload, at}`.
2. THE Engine SHALL provide `verifyChain(chain)`, which returns false WHEN any ticket is changed, removed or reordered.
3. THE Engine SHALL import `node:crypto` only in `core/audit.ts`.

### Requirement 29: Fake-data scan

**User Story:** As a maintainer, I want an automatic check that sample files hold no real personal data, so that real data never enters the repo.

#### Acceptance Criteria

1. WHEN `scripts/check-pii.mjs` finds in `data/`, `vaults/` or `db/` a MyKad-like number (`\d{6}-\d{2}-\d{4}`), a Malaysian phone number, an email not ending in `@example.com` or a 16-digit number, THE script SHALL print the file and line and exit with code 1.
2. WHEN it finds none, THE script SHALL exit with code 0.

### Requirement 30: Probe detection rule

**User Story:** As a data owner, I want narrowing question patterns flagged, so that I am alerted to probing.

#### Acceptance Criteria

1. THE Engine SHALL provide `detectProbe(history, call, now)`.
2. WHEN, counting the current call, the same caller has made 3 or more calls on the same line and topic within 15 minutes, and at least 2 of them contain a threshold phrase ("above", "over", "more than", "less than", "under", "at least", "below", "between") followed by a number or amount (for example "RM50k", "50,000", "RM 37.5k"), THE Engine SHALL return true.
3. IF those conditions are not met, THEN THE Engine SHALL return false.
4. THE Engine SHALL count only calls that reached the auditor or the probe step; `SEALED`, `NOT_ANSWERABLE`, `REPEAT`, `ALREADY_KNOWN` and other refusals do not count.

### Requirement 31: Request, approve and decline

**User Story:** As an asker, I want to request a line with a reason, and as an owner I want to approve it with tighter limits, so that consent is explicit.

#### Acceptance Criteria

1. WHEN `requestLine` is called by anyone other than `draft.from`, THE Engine SHALL refuse and leave the state unchanged.
2. WHEN `draft.from` calls `requestLine`, THE Engine SHALL create a `REQUESTED` line.
3. WHEN the owner calls `approveLine` with `changes`, THE Engine SHALL accept only changes that tighten the line: fewer allowed answers (at least 2 left), a smaller budget, or ask-first turned on.
4. WHEN an approval is accepted, THE Engine SHALL set the line to `OPEN`, record `approvedBy` and `approvedAt`, and start a fresh window.
5. WHEN the owner calls `declineLine`, THE Engine SHALL set the line to `CLOSED`.

### Requirement 32: Sealed matching

**User Story:** As a data owner, I want sealed terms to match common variations, so that simple rewording does not get past them.

#### Acceptance Criteria

1. THE Engine SHALL match sealed terms after lowercasing and stripping punctuation.
2. THE Engine SHALL match a term against any word that starts with it, and a multi-word term against consecutive words.
3. THE Engine SHALL check both the `everyone` list and the target's own list.
4. THE Engine SHALL return the same fixed reply `Can neither confirm nor deny.` whatever the lines, files, secrets or whether anything exists.

### Requirement 33: Auditor and knowledge

**User Story:** As a data owner, I want a floor check that never sees the true value, so that refusals reveal nothing.

#### Acceptance Criteria

1. THE Engine SHALL provide `knowledgeFor(state, secretKey, version)`, returning the stored knowledge, or the declared range `[lo, hi]` WHEN there is none or the version changed.
2. THE Engine SHALL provide `audit(knowledge, x, floor)` taking no true value.
3. WHEN `x <= lo` or `x > hi`, THE auditor SHALL return `ALREADY_KNOWN`.
4. WHEN `hi - x + 1 < floor` or `x - lo < floor` (and x is within range), THE auditor SHALL return `REFUSE_FLOOR`; otherwise it SHALL return `ANSWER`.
5. THE Engine SHALL provide `learn(knowledge, x, isYes)`: yes sets `lo = x`, no sets `hi = x - 1`.
6. THE Engine SHALL provide `revealedMillibits(secret, knowledge)` equal to `floor(1000 * log2((hi0 - lo0 + 1) / (hi - lo + 1)))`, with maximum `log2((hi0 - lo0 + 1) / floor)`.
7. WHEN `reseal` is called by anyone other than an owner, THE Engine SHALL refuse and leave the state unchanged.

### Requirement 34: Routing order

**User Story:** As a developer, I want a fixed order of checks, so that refusals are predictable and never depend on a secret.

#### Acceptance Criteria

1. WHEN `routeCall` runs, THE Engine SHALL apply these steps in order: (1) `SEALED` by keyword or by parser, before any line lookup; (2) `NO_LINE`, `LINE_PENDING`, `CLOSED`, `DEAD_LINE`, `POSSESSED`, expired; (3) `TOPIC_BLOCKED`; (4) `NOT_ANSWERABLE`; (5) `REPEAT`; (6) the auditor for thresholds; (7) the probe detector; (8) `REFUSED_FLOOR`; (9) `CONNECT`.
2. WHEN the auditor returns `ALREADY_KNOWN` or the cache hits, THE Engine SHALL treat the decision as final, record the call as answered with that value and charge 0.
3. WHEN the probe detector fires after the auditor refused, THE Engine SHALL return `POSSESSED` with reasons `PROBE` and `FLOOR`; WHEN it fires without a refusal, reason `PROBE` only.
4. THE Engine SHALL export `precheck(state, call, now)` that applies steps 1 and 2 only and returns either that refusal with its ticket or `CONTINUE` with no ticket.
5. WHEN `deliverAnswer` delivers a threshold answer, THE Engine SHALL map the value through `yes`, `no` and `negate` and apply `learn`; any other value SHALL leave knowledge unchanged.
6. WHEN `deliverAnswer` delivers, THE Engine SHALL write the cache entry and store `evidence` on the ticket.

### Requirement 35: Purity

**User Story:** As a developer, I want the engine deterministic, so that it can be tested and trusted.

#### Acceptance Criteria

1. THE Engine SHALL perform no I/O, database access or network calls.
2. THE Engine SHALL NOT call `Date.now()` or use randomness; time and IDs SHALL be passed as arguments.
3. THE Engine SHALL return new state and SHALL NOT mutate its inputs.
4. THE Engine SHALL decide `audit`, probe detection and sealed matching without access to a secret's true value.

### Requirement 36: Continuous integration

**User Story:** As a maintainer, I want type checks and tests to run automatically, so that regressions are caught before merge.

#### Acceptance Criteria

1. WHEN a pull request is opened or updated, or a commit is pushed to `main`, THE CI workflow SHALL run on Node 22.
2. THE CI workflow SHALL run `npm ci`, `npm run typecheck` and `npm test`, and fail if any step fails.

### Requirement 37: Correctness properties

**User Story:** As a maintainer, I want the safety guarantees checked as properties, so that no sequence of operations can break them.

#### Acceptance Criteria

1. THE test suite SHALL include a fast-check property test for each of P1 to P13, each running at least 200 runs, and none optional.
2. THE test suite SHALL include the worked example (Ben and Ana against `finops.q4.tools.remaining_rm`) as a unit test.
