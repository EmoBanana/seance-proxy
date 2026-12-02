# Design Document

## Overview

`core/` is a pure TypeScript library. Every function takes state, a call or action, and `now` or an ID as arguments, and returns new state plus a decision. Nothing in `core/` reads the clock, generates random values, touches I/O, or mutates its inputs. `node:crypto` is imported only in `core/audit.ts`. Server code (a later spec) supplies parsed questions, data versions, cache keys (SHA-256 hashes), IDs and `now`.

Part 1 builds the ledger (lines, routing, budgets, delivery, probes, audit chain). Part 2 adds consent, sealed subjects, the auditor, repeats and receipts, and amends `routeCall` and `deliverAnswer`. The floor is the guarantee; the probe detector is the alarm.

```mermaid
flowchart TD
  C[Call] --> S{1 sealed? keyword or parser}
  S -- yes --> SEALED
  S -- no --> L{2 line status}
  L -- no line / requested / closed / dead / possessed / expired --> REF[refuse]
  L -- open --> T{3 topic}
  T -- blocked --> TB[TOPIC_BLOCKED]
  T -- ok --> N{4 parsed none?}
  N -- yes --> NA[NOT_ANSWERABLE]
  N -- no --> R{5 cache hit?}
  R -- yes --> REPEAT
  R -- no --> A{6 audit threshold}
  A -- ALREADY_KNOWN --> AK[ALREADY_KNOWN]
  A -- ANSWER / REFUSE_FLOOR --> P{7 probe?}
  P -- yes --> POS[POSSESSED + reasons]
  P -- no --> F{8 floor refused?}
  F -- yes --> RF[REFUSED_FLOOR]
  F -- no --> CONNECT
```

## Architecture

### Files

| File | Responsibility |
|---|---|
| `core/types.ts` | All types, zod schemas for allowed answers and secrets |
| `core/bits.ts` | `costMillibits`, display helper (floor to 2 decimals) |
| `core/audit.ts` | `appendTicket`, `verifyChain`; only importer of `node:crypto` |
| `core/lines.ts` | `openLine`, `closeLine`, `releaseLine`, `refillIfWindowElapsed`, `requestLine`, `approveLine`, `declineLine` |
| `core/probes.ts` | `detectProbe` |
| `core/sealed.ts` | `isSealed`, `SEALED_REPLY` |
| `core/auditor.ts` | `knowledgeFor`, `audit`, `learn`, `revealedMillibits`, `reseal` |
| `core/cache.ts` | per-line `cacheKey -> value`, cleared on window reset |
| `core/routing.ts` | `routeCall`, `precheck` |
| `core/ledger.ts` | `deliverAnswer` |
| `core/views.ts` | `ticketForViewer` |
| `core/__tests__/` | unit tests, `arbitraries.ts`, `*.property.test.ts` |
| `scripts/check-pii.mjs` | fake-data scan of `data/`, `vaults/`, `db/` |
| `.github/workflows/ci.yml` | CI on pull request and push to `main` |

Placeholder Next.js pages live in `app/`. `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` are not modified.

### Conventions

- Functions return `{ state, decision, ... }` with a new `State`. Refused owner actions return the original state reference unchanged plus an error decision.
- Millibits are integers. Display uses `floor(millibits / 10) / 100`.
- Tickets are appended through `appendTicket` only, once per decision. `precheck` returning `CONTINUE` appends nothing.
- Failures are values (a decision or `{ ok: false, reason }`), not exceptions, for any input a caller can send.

## Components and Interfaces

```ts
type JackId = string;                       // "@wenn"
interface Jack { id: JackId; name: string; kind: "person" | "team"; owners?: JackId[] }

type LineStatus = "REQUESTED" | "OPEN" | "DEAD" | "POSSESSED" | "CLOSED";
interface Line {
  id: string; from: JackId; to: JackId; topics: string[];
  allowedAnswers: string[];                 // 2..16 unique, /^[A-Z][A-Z0-9_]*$/
  budgetMillibits: number; windowStart: number; windowDays: 7;
  spentMillibits: number; askFirst: boolean; status: LineStatus; expiresAt?: number;
  requestedBy?: JackId; reason?: string;    // <= 200 chars
  approvedBy?: JackId; approvedAt?: number;
}

interface Secret { key: string; owner: JackId; label: string; lo: number; hi: number; floor: number }
interface Knowledge { key: string; lo: number; hi: number; version: string }

type ParsedQuestion =
  | { kind: "threshold"; questionId: string; secretKey: string; x: number; negate: boolean;
      version: string; yes: string; no: string; cacheKey: string }
  | { kind: "computed"; questionId: string; cacheKey: string }
  | { kind: "documents"; cacheKey: string }
  | { kind: "none" }
  | { kind: "sealed" };

interface Call { id: string; from: JackId; to: JackId; topic: string; text: string; parsed?: ParsedQuestion }
interface Evidence { file: string; locator: string; sha256: string }
interface Ticket { seq: number; type: string; payload: unknown; at: number; prev: string; hash: string;
                   evidence?: Evidence[]; reasons?: ("FLOOR" | "PROBE")[] }

interface State {
  jacks: Record<JackId, Jack>;
  lines: Record<string, Line>;
  calls: Record<string, { call: Call; answeredWith?: string }>;
  chain: Ticket[];
  secrets: Record<string, Secret>;
  knowledge: Record<string, Knowledge>;
  cache: Record<string /* lineId */, { windowStart: number; entries: Record<string, string> }>;
  sealed: { everyone: string[]; byJack: Record<JackId, string[]> };
}
```

Decisions: `CONNECT`, `NO_LINE`, `TOPIC_BLOCKED`, `CLOSED`, `DEAD_LINE`, `POSSESSED`, `REJECTED_VALUE`, `DELIVERED`, `DUPLICATE`, `PENDING_APPROVAL`, `NOT_ANSWERING`, `SEALED`, `LINE_PENDING`, `NOT_ANSWERABLE`, `REFUSED_FLOOR`, `ALREADY_KNOWN`, `REPEAT`, `RESEALED`. Expired lines are refused with the `CLOSED` decision and an `expired` note on the ticket payload.

### Key signatures

- `costMillibits(allowedAnswers: string[]): number`
- `appendTicket(chain, type, payload, at, extra?)`: `hash = sha256(prev + canonicalJson({seq, type, payload, at}))`, with keys sorted recursively.
- `verifyChain(chain): boolean`
- `routeCall(state, call, now): { state; decision; lineId?; value?; reasons? }`
- `precheck(state, call, now): { state; decision } | { decision: "CONTINUE" }`
- `deliverAnswer(state, callId, value, now, evidence?): { state; decision; chargedMillibits }`
- `requestLine(state, draft, requester, now)`, `approveLine(state, lineId, approver, changes, now)`, `declineLine(state, lineId, approver, now)`, `openLine(state, draft, actor, now)`
- `isSealed(text, sealed, target): boolean`
- `knowledgeFor(state, secretKey, version): Knowledge`
- `audit(knowledge, x, floor): "ANSWER" | "ALREADY_KNOWN" | "REFUSE_FLOOR"`
- `learn(knowledge, x, isYes): Knowledge`
- `revealedMillibits(secret, knowledge): number`
- `reseal(state, key, actor, now)`
- `ticketForViewer(ticket, viewer, state)`

### Design decisions

- **Auditor takes no true value.** `audit` receives only knowledge, `x` and the floor, so its output cannot depend on the secret (P9). For `ALREADY_KNOWN` the implied answer is `x <= lo` yes, `x > hi` no, mapped through `negate`, `yes`, `no`.
- **Knowledge is global per secret.** It is keyed by `secretKey` and ignores caller and line, so splitting questions between callers gains nothing (P8).
- **Floor check detail.** For `lo < x <= hi`, the yes outcome leaves `[x, hi]` (size `hi - x + 1`) and the no outcome leaves `[lo, x - 1]` (size `x - lo`). The call is refused if either is below `floor`.
- **Probe history.** The detector reads the caller's earlier calls on the same line and topic from `state.calls`. Only calls that reached steps 6 or 7 are marked as counting (a `counted` flag set by `routeCall`), so refusals and free answers never count (P12).
- **Cache.** `cache[lineId]` stores the window start it was filled in. When `refillIfWindowElapsed` starts a new window, the entry is dropped. The cache key includes the data version supplied by the server, so a version change misses.
- **Delivery of threshold answers.** `deliverAnswer` maps the delivered value: equal to `yes` means value ≥ x (flipped if `negate`), equal to `no` the reverse; anything else leaves knowledge unchanged. It then calls `learn` and writes the cache.
- **Budget check order in `deliverAnswer`**: duplicate, then allowed-value check, then budget. A budget breach charges 0, sets DEAD and delivers nothing.
- **Owner consent.** `approveLine` merges `changes` only if each change tightens (subset of allowed answers with at least 2 left, budget not larger, `askFirst` not turned off). Otherwise it is refused without state change.
- **Sealed matching.** Text is lowercased, punctuation is replaced by spaces, then split into words. A single-word term matches any word with that prefix; a multi-word term matches consecutive words, each by prefix. The reply constant is exported from `sealed.ts` and used by every `SEALED` path.
- **Evidence.** `ticketForViewer` strips `evidence` unless the viewer is the target jack, one of its owners or `admin`. Other fields (decision, value, bits, reasons) are kept.
- **Alphabet.** Allowed answers match `^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$`.

## Data Models

Millibit budget example: 3 allowed answers cost `ceil(1000 * log2(3)) = 1585`. The worked example uses range 0–120,000, so declared size 120,001 and floor 20,000; the maximum revealed is `log2(120001 / 20000)` ≈ 2.58 bits.

Hash chain: `ticket[0].prev = "0".repeat(64)`; `hash[i] = sha256(hash[i-1] + canonicalJson({seq: i, type, payload, at}))`. `verifyChain` recomputes each hash and checks `seq` runs 0, 1, 2…, so changes, removal and swaps all break it.

## Error Handling

- Unauthorized actors (`openLine`, `approveLine`, `declineLine`, `reseal`, `requestLine`) get `{ ok: false, reason }` and the same state object.
- Sealed topics on a line draft produce `{ ok: false, reason: "SEALED_TOPIC" }`.
- Invalid secrets (`hi - lo + 1 < floor` or `floor <= 0`) are rejected by the zod schema.
- `audit` and `learn` never throw on out-of-range `x`; they return `ALREADY_KNOWN` and an unchanged interval.
- `scripts/check-pii.mjs` prints `file:line: reason` per finding and exits 1; 0 when clean.

## Correctness Properties

All use fast-check with at least 200 runs. Arbitraries (jacks, lines, secrets, knowledge, threshold questions, operation sequences) live in `core/__tests__/arbitraries.ts`.

- **P1 Budget**: for any sequence of open, call, answer and clock-advance operations, `spentMillibits ≤ budgetMillibits` within a window. (R6, R7, R9)
- **P2 Allowed answers**: every delivered value is one of the line's allowed answers. (R5, R7)
- **P3 Closed lines**: CLOSED, DEAD, POSSESSED, REQUESTED and expired lines never deliver and never charge. (R3, R12)
- **P4 Idempotency**: answering the same call twice charges once. (R8)
- **P5 Audit**: `verifyChain` holds after any sequence; changing, removing or swapping a ticket breaks it. (R10, R28)
- **P6 Cost**: positive for n ≥ 2, increasing with n, exactly 1000 for n = 2. (R26)
- **P7 Deny by default**: with no lines, every call is refused and the total charge is 0. (R1)
- **P8 Floor**: knowledge always contains the true value and never holds fewer values than the floor, for any interleaving of threshold questions from any callers on any approved lines, with clock advances and window resets. (R15, R16, R17, R33)
- **P9 Refusals don't peek**: two true values that produced the same answers so far lead to the same next decision, running the full `routeCall` path once per value. (R15, R16, R21, R35)
- **P10 Neither confirm nor deny**: a sealed question (by keyword or by parser) gets the same decision, reply and zero charge whatever the lines, budgets, knowledge and true values. (R11, R32)
- **P11 Owner consent**: nothing is delivered on a line the target or an owner has not opened or approved; approval or opening by anyone else leaves state unchanged; no line holds a sealed topic. (R12, R13, R14)
- **P12 Repeats are free**: the same parsed question on the same line, window and data version returns the same value, charges 0 and never counts towards the probe detector. (R19, R30)
- **P13 Receipts stay with the owner**: `ticketForViewer` never returns evidence to anyone but the target, its owners or admin. (R22)

## Testing Strategy

- Unit tests per module, including the worked example (Ben and Ana, `finops.q4.tools.remaining_rm`, range 0–120,000, floor 20,000, true value 37,400) with its five steps and the 2.26 of 2.58 bits figure.
- One `*.property.test.ts` per group of properties, with fast-check `numRuns: 200` or more.
- P9 runs the real `routeCall` path twice per generated history, once per true value, where the true value only decides which answers were delivered.
- `npm run test:core` runs `core/__tests__`; `npm test` runs everything; `npm run typecheck` runs `tsc --noEmit`.
- CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run typecheck` and `npm test` on Node 20.
