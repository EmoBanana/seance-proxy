---
inclusion: always
---

# Tech stack and commands

## Stack
- TypeScript (strict), Node.js 22+, npm. One repo, one Next.js app plus a Slack bot process.
- **Web + API**: Next.js (App Router), Tailwind CSS, shadcn/ui components, lucide-react icons. Polling every 1.5 s for live updates (no websockets).
- **Rules engine**: `core/` is pure TypeScript with no I/O, no `Date.now()`, no randomness (time and IDs are passed in). Tests with Vitest; property tests with **fast-check** (200+ runs each).
- **Validation**: zod at every boundary.
- **Storage**: SQLite via `better-sqlite3` at `DB_PATH` in local mode; an in-memory store in sandbox mode. Both implement one `Store` interface in `server/store.ts`.
- **Local model**: Ollama at `OLLAMA_HOST` (default `http://127.0.0.1:11434`) using the `ollama` npm package. Model from `OLLAMA_MODEL` (default `gemma4:26b`, fall back to `OLLAMA_FALLBACK_MODEL`, default `gemma4:12b`, if the first is missing or times out). Always call with `temperature: 0` and a JSON schema in `format` so the reply is constrained to the allowed answers.
- **Model providers** behind one interface in `server/llm/provider.ts` (`complete(system, prompt, jsonSchema) -> { json, model }`, used by the parser, the document reader and the juror), chosen by `LLM_PROVIDER`:
  - `ollama` (default in local mode): the local model above.
  - `gemini` (default in sandbox mode when `GEMINI_API_KEY` is set): the same Gemma 4 family hosted on the Gemini API via `@google/genai`. Model `GEMINI_MODEL` (default `gemma-4-26b-a4b-it`), falling back to `GEMINI_FALLBACK_MODEL` (default `gemini-3.5-flash-lite`) if the reply doesn't parse or the model is rate-limited. Call `generateContent` with `temperature: 0`, a `systemInstruction`, `responseMimeType: "application/json"` and `responseJsonSchema` (the call's schema); keep thinking at the lowest level the model allows. Validate the reply with zod either way.
  - `rules`: deterministic rule-based agents. Used when no provider is configured, when a provider fails, or when the sandbox quota is used up.
- **Sandbox quota** (only with `gemini`): at most `SANDBOX_LLM_PER_IP_PER_10MIN` (default 20) model calls per IP per 10 minutes and `SANDBOX_LLM_PER_DAY` (default 400) per day; beyond that, answer with `rules` and say so in the UI.
- **Slack**: `@slack/bolt` in **Socket Mode** (`SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`), run as a separate process with `npm run bot`. The bot talks to the app over HTTP (`EXCHANGE_URL`).
- **Familiar** (Crew app, other repo) talks to the app over HTTP with a bearer token per personal jack (`FAMILIAR_TOKEN_WENN`).

## Bits
Store bits as integer **millibits**. The cost of an answer set with `n` values is `ceil(1000 * log2(n))` (1000 for yes/no, 1585 for three values). Budgets are stored in millibits. Display bits as millibits ÷ 1000 rounded **down** to 2 decimals (1585 → "1.58", 10415 → "10.41") everywhere: UI, Slack and API.

## Disclosure engine
- Secrets are whole ringgit (integers). Knowledge is an inclusive integer interval and its size is `hi - lo + 1`. A threshold question means "value ≥ x"; the parser maps "above X" → `x = X + 1`, "at least X" → `X`, "below X" → `X` with `negate`.
- `core/auditor.ts` never receives a true value: refusals come from knowledge, the question and the floor only.
- Revealed bits for a secret: `floor(1000 × log2(declared size ÷ current size))` millibits, shown with the floor-to-2-decimals rule (the demo reaches 2.26 of 2.58).
- Vault policy: `vaults/<team>/vault-policy.json`, zod-validated: `modelReads`, `codeOnly`, `secrets`, `questions`. Files it doesn't list are never opened.
- Per call: `precheck` → parser (the model sees only the question and the templates) → `routeCall` → compute (plain code) or document reader (model, constrained to allowed answers) → `deliverAnswer`.
- Data versions and cache keys are SHA-256 hashes computed in `server/`; `core/` only compares the strings.

## Scripts
`dev` (web), `bot` (Slack bot), `dev:all` (both, with `concurrently`), `build`, `start`, `test`, `test:core`, `typecheck`, `check:pii`, `seed`, `reset`, `ollama:check` (prints whether the configured models are pulled and answers a one-word test).

## Environment
`MODE=local|sandbox`, `LLM_PROVIDER=ollama|gemini|rules`, `PORT`, `DB_PATH`, `OLLAMA_HOST`, `OLLAMA_MODEL`, `OLLAMA_FALLBACK_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `SANDBOX_LLM_PER_IP_PER_10MIN`, `SANDBOX_LLM_PER_DAY`, `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `EXCHANGE_URL`, `FAMILIAR_TOKEN_WENN`, `DEMO_ADMIN_TOKEN`, `ACCESS_REQUEST_URL` (optional; a link template with `{owner}` and `{question}` that refusals offer as the proper route). `GEMINI_API_KEY` is server-only: never prefix it with `NEXT_PUBLIC_`, never send it to the browser, never log it. Keep `.env.example` up to date; never commit `.env`.
