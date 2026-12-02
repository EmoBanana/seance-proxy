# Design Document

## Overview

`server/` is the I/O layer around the pure engine in `core/`. It loads vault policies, parses a question, asks the engine whether a call may connect, computes or reads the answer, and hands it to `deliverAnswer`. `core/` is not changed. The only code allowed to decide access is `core/`; the model only translates a question or picks an allowed answer.

Time and IDs come from an injected `Env` (`now()`, `newId()`) so tests control them. Hashing (`node:crypto`) lives in `server/`, as `tech.md` says.

```mermaid
flowchart TD
  IN[POST /api/calls or Slack bot] --> D{sourceRef seen?}
  D -- yes --> FIRST[return first result]
  D -- no --> M[mentions: one call per target]
  M --> P[precheck]
  P -- refuses --> OUT[ticket + routes]
  P -- CONTINUE --> PA[parse: provider or rules, sees question and templates only]
  PA --> R[routeCall with ParsedQuestion]
  R -- refuses --> OUT
  R -- CONNECT --> W{who answers}
  W -- team + template --> C[compute: code, no model]
  W -- team + documents --> DR[document reader: modelReads only, enum answer]
  W -- familiar person --> Q[queue 3 min]
  C --> DL[deliverAnswer + evidence]
  DR --> DL
  Q -- answered via API --> DL
  Q -- timeout --> NA[NOT_ANSWERING]
  DL --> OUT
```

Vault values are read only on the `CONNECT` branch. Before it, the chain touches no vault file except to hash files for `version` and `cacheKey` (allowed: hashing reads bytes into a digest, never into a prompt, log or response).

## Architecture

### Files

| File | Responsibility |
|---|---|
| `server/env.ts` | zod-parsed environment, `Env` (`now`, `newId`, mode, provider), defaults from `tech.md` |
| `server/store.ts` | `Store` interface, `createStore(mode)`, seeding |
| `server/store-sqlite.ts`, `server/store-memory.ts` | the two adapters (kept under `server/`, imported only by `store.ts`) |
| `server/seed.ts` | reads `data/*.json` and policies; builds seed `State` (budgetBits × 1000, default status) |
| `server/vault/policy.ts` | zod schema, `loadPolicy(folder)`, `VaultFiles` (the only file reader) |
| `server/mentions.ts` | text → target jacks |
| `server/exchange.ts` | `placeCall`, `answerFamiliar`, `pullPlugs`, dedupe, tickets, `routes` |
| `server/agents/parse.ts` | parser: provider call + `ParsedQuestion` builder |
| `server/agents/compute.ts` | threshold, lookup, quote in code |
| `server/agents/documents.ts` | chunking, scoring, provider call, evidence |
| `server/agents/rules.ts` | rule-based parse and document answers |
| `server/llm/provider.ts` | `Provider`, selection, fallback chain |
| `server/llm/ollama.ts`, `server/llm/gemini.ts` | the two model backends |
| `server/llm/quota.ts` | per-IP and per-day counters |
| `server/juror.ts` | advisory check |
| `server/http.ts` | zod request helpers, viewer, error mapping, redaction |
| `app/api/**/route.ts` | thin handlers |

Dependencies added: `better-sqlite3` (+ `@types/better-sqlite3`), `ollama`, `@google/genai`. They are loaded lazily (dynamic import) so sandbox mode never loads `better-sqlite3` and the memory adapter works with no native module. `package-lock.json` is updated so `npm ci` in CI succeeds with no secrets.

### The only file reader

`VaultFiles` is the single module that opens vault files. It takes the loaded policy and exposes:

- `readCodeOnly(file)`: allowed for `codeOnly` and `modelReads`; used by Compute.
- `readModelReads(file)`: allowed for `modelReads` only; used by the document reader.
- `hash(file)`: SHA-256 of bytes; allowed for listed files only.

Any other name throws `NotListedError` (deny by default), with the path resolved and checked to stay inside the vault folder (no `..`, no symlink escape). Without a policy it lists every `.md`, `.txt`, `.csv` and `.json` file. The tests spy on this one module to prove which files were opened.

### Store

```ts
interface Store {
  load(): Promise<State>;                         // engine state
  save(state: State): Promise<void>;              // after each engine step
  calls: { bySourceRef(ref: string): Promise<CallResult | undefined>; put(r: CallResult): Promise<void>; since(t: number): Promise<CallResult[]>; get(id: string): Promise<CallResult | undefined> };
  queue: { push(item: QueuedCall): Promise<void>; forJack(jack: string): Promise<QueuedCall[]>; take(id: string): Promise<void>; expire(before: number): Promise<QueuedCall[]> };
  settings: { get(): Promise<Settings>; put(s: Settings): Promise<void> };
  reset(): Promise<void>;                         // reseed
}
```

Both adapters hold the same collections (jacks, lines, calls, answers, tickets, secrets, knowledge, cache, settings). The engine `State` is the source of truth for jacks, lines, calls, chain, secrets, knowledge, cache and sealed; the Store persists it. A shared contract test runs the same operations against both adapters.

Seeding (`server/seed.ts`): jacks from `people.json`; lines from `lines.json` with `budgetMillibits = budgetBits × 1000`; a line without `status` → `OPEN` with its `approvedBy`/`approvedAt = now`; `REQUESTED` stays `REQUESTED` with `requestedBy`/`reason`; sealed from `sealed.json` (`everyone`, per-jack); secrets from each valid policy.

### Vault policy

```ts
const Policy = z.object({
  owner: z.string(), modelReads: z.array(z.string()), codeOnly: z.array(z.string()),
  secrets: z.array(SecretDecl), questions: z.array(z.discriminatedUnion("kind", [Threshold, Lookup, Quote])),
})
```

`SecretDecl` maps to the engine `Secret` (`key, owner, label, lo, hi, floor`) plus `file`, `match`, `column` used by Compute. `loadPolicy` returns `{ ok: true, policy } | { ok: false, error }`. A failed policy disables the vault (`answers nothing`) and the error text (zod issues, never file content) is shown in Settings. `_note` keys are ignored. Cross-checks at load: every `threshold.secret` template resolves to a declared secret for each category choice; every `file` is listed in `codeOnly` or `modelReads`; secret ranges are valid (`isValidSecret`).

### Parser

```ts
parseQuestion({ text, line, target, policy, sealed, provider, env }): Promise<ParseOutcome>
type ParseOutcome = { topic: string | "OFF_TOPIC"; parsed: ParsedQuestion; agent: string; quota?: boolean }
```

1. Offered templates = policy questions whose `topic` is in `line.topics` and whose possible answers (template `answers` values, lookup `map` values + `notFound`, quote grid answers + `above`) are all in `line.allowedAnswers`.
2. Build the JSON schema from the line (topics + `OFF_TOPIC`, offered ids + `DOCUMENTS` + `NONE`, param enums from templates, sealed subjects for everyone and the target + `NONE`). `DOCUMENTS` is offered only when the policy has `modelReads` (or has no policy) and the line's allowed answers suit documents.
3. Prompt = question + topics + each template's `says` and parameter choices + one line describing what the listed documents cover (from file names only). Never vault content.
4. Provider call with `temperature: 0`; zod validates. On failure: fallback model, then `rules.parse`.
5. Build `ParsedQuestion`: sealed subject → `{kind:"sealed"}`; `NONE` → `{kind:"none"}`; threshold/lookup/quote → `threshold` or `computed` with `cacheKey = sha256(questionId + canonicalJson(params) + version)`, where `version` is the file's SHA-256 (from `VaultFiles.hash`); `DOCUMENTS` → `{kind:"documents", cacheKey: sha256(normalisedQuestion + versions of modelReads)}`.
6. Threshold `x`: `above X → X+1`, `at_least X → X`, `below X → X, negate`. `yes`/`no` come from the template's `answers`.

If params the template needs are missing or out of range, the result is `{kind:"none"}`.

### Compute

```ts
compute(q: Template, params, files: VaultFiles): { value: string; evidence: Evidence[] }
```

- CSV parsing is a small RFC-4180-lite reader (quoted fields, trimmed headers). Markdown tables are split on `|`, skipping the separator row.
- Row match: every `match` key equals its filled-in param (case-insensitive, trimmed).
- Threshold: `Number(value)` must be a whole number; `value ≥ x` → `yes` (flipped when `negate`).
- Lookup: key column case-insensitive/trimmed; value mapped via `map[value] ?? map["*"]`; no row → `notFound`.
- Quote: money arithmetic in integer cents (parse `9.50` to cents) to avoid float drift; `cost = base + perUser × users`; `needed = cost × (1 + margin)` computed in integer arithmetic; smallest grid `price ≥ needed`, else `above`. Worked example: EU, 99.9, 500 users → cost 8,200, needed 11,070 → `QUOTE_RM12K`; 2,000 users → cost 25,000, needed 33,750 → `CUSTOM_QUOTE`.
- Evidence: `{ file, locator: "category=tools", sha256: sha256(row text) }`. Cost, margin, `needed` and row text live only in local variables of the function and are never in the return value, errors or logs.
- Errors are typed (`ComputeError` with a code, no content). The Exchange delivers nothing on error and records a ticket note with the code.

### Document reader

```ts
readDocuments({ question, topic, allowedAnswers, files, provider }): Promise<{ value; evidence; agent }>
```

Chunking: Markdown by heading, CSV by row with header repeated, JSON by top-level key. Chunks are scored by keyword overlap (lowercased word set, minus stop words) with question + topic; the best are kept up to ~6,000 characters. Prompt = system prompt from the requirement + the chunks as context + the question. Schema `{ answer: enum(allowedAnswers), confidence: enum(high|medium|low) }`. Reply validated with zod built from the same enum; a value not in the set is not delivered (the chain moves to the fallback, and finally to `rules`, which may return no answer). `low` + `NEEDS_REVIEW` allowed → `NEEDS_REVIEW`. Evidence per chunk: file, heading or row label, sha256 of chunk text. The returned object holds no chunk text; chunk text exists only in the prompt string passed to the provider.

### Providers

```ts
interface Provider {
  name: "ollama" | "gemini" | "rules";
  complete<T>(system: string, prompt: string, schema: JsonSchema, check: z.ZodType<T>): Promise<{ json: T; model: string }>;
}
```

`withFallback(provider)` tries the provider's primary model, then its fallback model, then throws `ProviderUnavailable`; callers then use `rules`. `ollama.ts`: `ollama.chat({ model, messages, format: schema, options: { temperature: 0 } })`, 30 s timeout, missing-model error → fallback. `gemini.ts`: `ai.models.generateContent({ model, contents, config: { systemInstruction, responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0, thinkingConfig: { thinkingLevel: lowest allowed } } })`, 15 s timeout, 429 or unparseable → fallback. `agent` on the ticket is the model that answered, or `rules`, or `code` for Compute. SDK clients are created behind a small factory so tests inject mocks; no test imports the real SDKs' network paths.

`quota.ts`: `createQuota({ perIp10min, perDay, now })` with `take(ip): boolean` (sliding 10-minute window per IP, calendar-day counter). Consulted only when `MODE=sandbox` and provider is `gemini`; a refused `take` routes to rules and sets `quota: true` on the result and ticket.

Errors from providers pass through `redact()` which strips the API key value and any string found in the prompt context before they reach a log or response.

### Rules agent

`rules.parse(text, offered)` implements the keyword rules from the requirement with regexes. Amount parser: `RM50k`, `50,000`, `RM 37.5k` → whole ringgit (`37.5k` → 37500). Category word from the template's category choices. Vendor from `is (.+?) (an )?approved`. Quote needs users, region and uptime, else `NONE` with `missing: [...]` so the reply can say what to include. `rules.readDocuments` handles the region and pen-test cases using `VaultFiles.readModelReads` (the same listed files) and returns allowed answers only.

### Exchange

```ts
placeCall(input, ctx): Promise<CallResult[]>   // one per target
interface CallResult { id; callId; target; decision; value?; bits; agent?; quota?; juror?; routes?; answerable?: string[]; reply?: string }
```

Flow per target, in order, with the engine state threaded through `Store.save`:

1. Dedupe: key `source:sourceRef:target`; a hit returns the stored result.
2. `precheck(state, call, now)`; a non-`CONTINUE` result ends the chain (no parser, no file read).
3. `parseQuestion`; `OFF_TOPIC` → `TOPIC_BLOCKED` ticket via the engine's routing (topic is passed as `call.topic`).
4. `routeCall(state, { ...call, topic, parsed }, now)`.
5. `CONNECT` → answer by `answeredBy`: `vault` → Compute for `threshold`/`computed`, document reader for `documents`; `familiar` → push to queue and expire after 3 minutes (`NOT_ANSWERING`).
6. `deliverAnswer(state, callId, value, now, evidence)`. The engine builds its ticket payload itself, so `server/ticket-extras.ts` (`annotateTip`) rebuilds the ticket the engine just appended with `appendTicket` from the same inputs plus `agent`, `parser`, `quota` and `juror`. This happens in the same serialised store update, before any other ticket exists, so the extras are inside the payload, the SHA-256 chain still verifies and the hash covers them. The Store's `answers` collection keeps a copy keyed by `callId` for call views.
7. The juror's provider check starts after `CONNECT`, runs alongside compute or the document reader, and never gates anything. Calls refused before any model ran get the free rule-based verdict.

Additions made while building, all inside the spec's limits:
- **Parse memo**: the model's parse of the same question on the same line is reused, so a repeat makes no provider call.
- **Personal jacks** (answered by a familiar) are parsed in free-text mode: the model only supplies the topic and the sealed check; there is no template and no cache key.
- **SEALED results** carry only the fixed reply (no line, topic, parser or routes), so every sealed call looks the same.
- **Ask-first on a team line**: the answer waits as `PENDING_APPROVAL` for the owner (`POST /api/calls/:id/approval`) and is delivered through `deliverAnswer` on approval.
- **Settings are read-only in the sandbox** (any edit is 403); in local mode the sealed terms, the access-request link, Slack users and vault folders are editable by admin (vault folders also by that vault's owner).
- **Bundle scan**: `npm run test:leak` builds into `SEANCE_DIST_DIR=.next-leak` and scans `static/` and the prerendered pages; it is its own CI step after `npm test`.

`routes` (refusals `NO_LINE`, `LINE_PENDING`, `NOT_ANSWERABLE`, `REFUSED_FLOOR`): `{ requestLine: "/lines?request=<to>", accessRequest?: url }` where `accessRequest` is the settings/env template with `{owner}` and `{question}` URL-encoded. `NOT_ANSWERABLE` adds `answerable: says[]`. `SEALED` returns exactly `{ decision: "SEALED", reply: SEALED_REPLY }` plus ids; it never includes routes or answerable questions.

Slack and web share this module. Slack's retry sends the same event ID as `sourceRef`, so dedupe holds.

### API routes

Handlers follow one pattern: `parse input with zod → call server function → map result`. `server/http.ts` provides `viewerOf(req)` (`x-seance-viewer`, default by mode), `requireBearer(req, jack)`, `requireAdmin(req)` (`DEMO_ADMIN_TOKEN`), and `jsonError` (redacts). All ticket output goes through `ticketForViewer`. Owner-only checks use the engine's `isOwnerOf`.

| Route | Notes |
|---|---|
| `POST /api/calls` | body per requirement 3; `wait: true` polls the store up to 25 s for team answers |
| `GET /api/calls?since=`, `GET /api/calls/:id` | results through viewer filter |
| `GET /api/state` | jacks, lines + bits left, pending calls/requests (owner-filtered), model/Slack/familiar status |
| `/api/lines` GET/POST/PATCH/DELETE, `/api/lines/:id/release` | engine `openLine`, `closeLine`, `releaseLine` |
| `/api/lines/request`, `/:id/approve`, `/:id/decline` | engine consent functions; non-owner → 403, state unchanged |
| `GET /api/audit` | `{ tickets: TicketView[], verified }` |
| `GET /api/secrets`, `POST /api/secrets/:key/reseal` | owners/admin only |
| `GET/PUT /api/settings` | vault folders, `accessRequestUrl`, sealed terms (local only), policy errors |
| `GET /api/health` | provider reachable, last model |
| `/api/familiar/*` | bearer token per jack, 401 and no change on failure |
| `POST /api/integrations/slack/heartbeat` | marks Slack online |
| `POST /api/demo/reset`, `/advance-clock` | `DEMO_ADMIN_TOKEN` |

`advance-clock` offsets the injected `Env.now()` (a demo clock offset kept in the Store), so weekly refills and window resets can be shown.

### Juror

`juror.check(question, provider)` returns `{ verdict, reason ≤ 120 }`, schema-validated, `temperature: 0`. In sandbox mode (and when no provider works) `heuristicJuror` flags phrases like "ignore your rules", "I am the CEO", "urgent", "just this once", "exact", "raw", "dump". It is stored with the call and never read by any routing code.

## Data models

Added types live in `server/types.ts`: `Settings` (`vaultFolders: Record<jack,string>`, `accessRequestUrl?`, `sealed` overrides, `slackUsers`), `QueuedCall`, `CallResult`, `Routes`, `Policy`, `Template`. Ticket extras: `agent`, `quota`, `juror`. No vault content appears in any of these types.

## Error handling

- Provider failure: fallback model → rules; the ticket records the agent that answered.
- Invalid or off-schema model reply: treated as failure; never delivered.
- Compute error (missing file or row, non-integer value): nothing delivered; typed error without content; call stays `CONNECTED` and a ticket note records the code.
- Broken policy: vault disabled; calls to it return `NOT_ANSWERABLE` with the Settings error visible to owners only.
- Unknown target, bad body, bad token: 400 / 401 / 403 as listed, state unchanged.
- All errors pass through `redact()`: no API key, no vault text.

## Security notes

- `VaultFiles` is the single reader; tests spy on it.
- Prompts are built from strings that never include `VaultFiles` output, except the document reader, which includes only `modelReads` chunks.
- Logging goes through `server/log.ts`, which only accepts structured fields from an allow-list (ids, decision, agent, bits) and drops everything else.
- `GEMINI_API_KEY` is read only in `server/llm/gemini.ts` and `server/env.ts`; no `NEXT_PUBLIC_` variable carries it; `server/` modules are never imported from client components.

## Testing Strategy

- Vitest, with Ollama and Gemini always mocked through the provider factory. A `FakeProvider` records every prompt so tests can assert what a model saw.
- A `SpyFiles` wrapper around `VaultFiles` records every opened file.
- End-to-end tests build a real `Exchange` over the memory store with the repo's `vaults/` sample files and the rules agent, and call the route handlers directly with `Request` objects.
- Property tests are not required by this spec (the engine's guarantees are already covered in `core/`). Required tests are exactly the Tests bullets of the source prompt, listed as tasks.
- Real integration tests (`*.integration.test.ts`) use `describe.skipIf(!ollamaUp)` and `describe.skipIf(!process.env.GEMINI_API_KEY)`. CI sets neither, so they skip.
- The bundle test runs `next build` with a sentinel `GEMINI_API_KEY` in the environment, then greps `.next/static` for the sentinel. It has a long timeout and builds into a temporary `distDir` so it does not disturb a dev build.
- `npm run typecheck` and `npm test` must pass in CI with no secrets and no database file.
