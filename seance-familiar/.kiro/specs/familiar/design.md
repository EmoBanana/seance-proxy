# Design: familiar (spec 5)

## Overview

```mermaid
flowchart LR
  S[Slack @wenn] --> X[Séance Proxy exchange]
  X -- queue --> Q[(familiar queue)]
  subgraph Mac[Wenn's Mac]
    B[backend/server.py FastAPI] -- poll + heartbeat --> Q
    B -- read --> N[(notes/)]
    B -- chat, schema-forced --> O[Ollama · Gemma]
    B -- append --> L[(logs/summons-log.jsonl)]
    UI[Familiar page · ui/dist/index.mjs] -- gateway proxy, HMAC-signed --> B
  end
  B -- one allowed value --> X
```

Only `{callId, value}` crosses the wire to the exchange, and `value` is always one of the call's `allowedAnswers`. Note text goes to the local Ollama only.

## Files

| File | Role |
|---|---|
| `pyproject.toml` | Package `seance-familiar`, Python ≥ 3.12, deps `fastapi`, `uvicorn`, `httpx`, `ollama`; extra `test` with `pytest`, `respx`. Only the `backend` package is listed, so `pip install .` works with the other top-level folders present. |
| `backend/server.py` | FastAPI app, lifespan (start/stop the poller), routes, `main()` reading `PORT` (fallback 8787). Runs as a script (`python backend/server.py`) or as `backend.server`. |
| `backend/crew.py` | The Crew seam: `verify_proxy_request(request, app_name)`, `get_app_data_dir()`, `get_app_config()`, `set_app_config(cfg)`. |
| `backend/config.py` | Defaults, env fallbacks, validation for `PUT /config`, the public (token-free) view. |
| `backend/notes.py` | Read, split by heading, score, select up to 4,000 characters. |
| `backend/model.py` | The schema, the call card, the Ollama call with fallback, reply validation. |
| `backend/exchange.py` | `httpx` client for the familiar API. |
| `backend/familiar.py` | State: seen ids, call records, pause flag, poll loop, approve/deny, log. |
| `backend/tests/` | pytest suite. |
| `ui/src/App.tsx` | The page. `ui/src/api.ts` (typed backend client), `ui/src/style.ts` (scoped CSS), `ui/src/sdk.d.ts` (local SDK declaration). |
| `ui/harness/` | A local page that mocks the SDK and the backend, for screenshots (`npm --prefix ui run harness`). |

## Crew seam (`backend/crew.py`)

`kirocrew-client` is source-only (installed from a Kiro Crew checkout, not PyPI), so `pyproject.toml` cannot depend on it. `crew.py` uses it when it is importable and has a local implementation otherwise:

- **`verify_proxy_request(request, app_name)`** checks `X-KiroCrew-Proxy: <ts>:<hex>` = HMAC-SHA256(secret, `"<ts>:<METHOD>:<raw path[?query]>:<sha256(body)>"`), with `|now − ts| ≤ 60 s` and a constant-time compare. The secret is `KIROCREW_PROXY_SECRET` (injected by the gateway when `KIROCREW_APP_NAME` matches), else `<KIROCREW_HOME>/apps/<name>/.app_secret` for older gateways. No secret means every check fails (fail closed). The target is the raw request target (`scope["raw_path"]` plus `?query_string`), the bytes the gateway signs. Implemented locally because the scheme is small and a FastAPI body has to be awaited; the library's function shape varies between Crew versions.
- **`get_app_data_dir()`**: `FAMILIAR_DATA_DIR` if set (local dev and tests), else `<KIROCREW_HOME or ~/.kiro/crew>/apps/seance-familiar/data`, the same path `kirocrew_client` computes.
- **`get_app_config()` / `set_app_config(cfg)`**: through the client's `get_app_config` / `set_app_config` (3-second timeout) when `kirocrew_client` is importable, and always mirrored to `config.json` in the app data directory (mode 600, because it holds the token), which is also the fallback when the gateway can't be reached.

## Config (`backend/config.py`)

| Key | Env fallback | Default | Validation on `PUT /config` |
|---|---|---|---|
| `exchangeUrl` | `FAMILIAR_EXCHANGE_URL` | `http://localhost:3000` | `http`/`https` URL, trailing `/` trimmed |
| `jack` | `FAMILIAR_JACK` | `@wenn` | `@` + 1-64 of `[a-z0-9._-]` |
| `familiarToken` | `FAMILIAR_TOKEN` | `""` | string ≤ 512; empty or absent keeps the stored token |
| `notesDir` | `FAMILIAR_NOTES_DIR` | `<data>/notes` | non-empty path; `~` expanded |
| `ollamaHost` | `OLLAMA_HOST` | `http://127.0.0.1:11434` | `http`/`https` URL |
| `ollamaModel` | `FAMILIAR_OLLAMA_MODEL` | `gemma4:26b` | 1-128 of `[A-Za-z0-9._:/-]` |
| `pollSeconds` | `FAMILIAR_POLL_SECONDS` | `2` | number, 1 to 60 |

Precedence: Crew app config, then env, then default. Unknown keys are refused (400). The public view replaces `familiarToken` with `tokenSet: bool`.

## Notes (`backend/notes.py`)

- Files: `*.md` and `*.txt` under `notesDir` (recursive, hidden files and folders skipped, files over 512 KB and beyond the first 500 skipped), read as UTF-8 with replacement.
- Sections: a new section starts at each Markdown heading line (`#` to `######`). Text before the first heading is a section titled by the file name. A `.txt` file without headings is one section.
- Keywords: lower-case words from the question and the topic (the topic split on `_` and `-`), at least 3 letters or containing a digit (`4.2`), minus a short stopword list.
- Score: the number of distinct keywords in the section body, plus 2 for each keyword in the heading or the file name. Score 0 sections are dropped.
- Selection: highest score first (ties: file order), each section rendered as `## <file> · <heading>\n<body>`, added while the total stays within 4,000 characters; the first section that doesn't fit is cut to the remaining room. The result is never longer than 4,000 characters.

## Model (`backend/model.py`)

- Schema: `{"type":"object","properties":{"answer":{"type":"string","enum":allowed},"confidence":{"type":"string","enum":["high","medium","low"]}},"required":["answer","confidence"],"additionalProperties":false}`.
- System message: the `SKILL.md` body below the front matter. User message: the call card from the skill (`FROM`, `TOPIC`, `QUESTION`, `ALLOWED ANSWERS: A | B`, `NOTES:` and the selected sections, or `(no matching notes)`).
- Call: `ollama.AsyncClient(host).chat(model, messages, format=schema, options={"temperature": 0})` inside a 30-second `asyncio.wait_for`.
- Fallback: on `ResponseError` 404 (model missing) or a timeout, retry once with `gemma4:12b` (skipped when that is the configured model). A connection error means Ollama is unreachable: no retry.
- `validate_reply(content, allowed)`: `content` must parse as a JSON object with exactly the keys `answer` and `confidence`; `answer` is a string equal (case and whitespace included) to one allowed answer; `confidence` is `high`, `medium` or `low`. Anything else returns `None`. Low confidence becomes `NEEDS_REVIEW` when it is allowed.
- Outcome: `Draft(answer, confidence, model)` or `NoDraft(reason)` with reason `ollama_unreachable`, `model_failed` or `invalid_reply`.

## Exchange client (`backend/exchange.py`)

`httpx.AsyncClient` (10-second timeout) with `Authorization: Bearer <token>`. `heartbeat()`, `fetch_calls(jack)`, `answer(callId, value)` (returns `result`; 404 with `NOT_QUEUED` raises `NotQueued`), `pull_plugs()`. A 401 raises `Unauthorized`. A new client is built when the config changes.

## Familiar state (`backend/familiar.py`)

Call record: the exchange fields plus `status`, `draft`, `confidence`, `model`, `value`, `decision`, `handledAt`, `reason`.

```mermaid
stateDiagram-v2
  [*] --> THINKING: new call id
  THINKING --> SENT: not ask-first, valid draft, sent
  THINKING --> PENDING: ask-first, valid draft
  THINKING --> NEEDS_YOU: no valid draft
  THINKING --> PENDING: not ask-first but paused
  PENDING --> SENDING: approve
  NEEDS_YOU --> SENDING: approve with a value
  SENDING --> SENT: exchange accepted
  SENDING --> EXPIRED: 404 NOT_QUEUED
  SENDING --> PENDING: network error (retry by hand)
  PENDING --> DENIED: deny
  NEEDS_YOU --> DENIED: deny
  PENDING --> EXPIRED: expiresAt passed
  NEEDS_YOU --> EXPIRED: expiresAt passed
```

- **Once only**: the id goes into `seen` (insertion-ordered, capped at 5,000) before any work, inside the poll, so a repeat in the same or a later poll is skipped. Handling runs in its own task so heartbeats keep going while the model thinks; one semaphore keeps Ollama to one call at a time. `drain()` awaits the tasks (used by tests and shutdown).
- **Sending** happens in one place, `_send(record, value)`, which refuses unless `value ∈ allowedAnswers`, the familiar is not paused and the status allows it; it moves to `SENDING` before the network call so two approvals can't both send.
- **Paused**: `pull_plugs()` sets `paused` first, then calls the exchange. The poll loop skips work while paused; `_send` refuses; a non-ask-first draft made while paused waits as `PENDING`.
- **Log**: one line per outcome (`SENT`, `DENIED`, `EXPIRED`) with `decision` = the exchange's decision for sent calls, `DENIED_BY_OWNER` or `NOT_QUEUED`/`EXPIRED`; `answer` = the value sent or `null`; `bitsLeft` = `result.bits` when present, else the call's `bitsLeft`; `model` = the model that drafted it or `null`. `questionShort` is the question cut to 60 characters (57 + `...`).
- **Status**: `connected` is true after a successful heartbeat and false after any poll error; `lastPoll` is the time of the last attempt; `lastError` is a plain sentence. `ollamaReachable` comes from `GET {ollamaHost}/api/tags` (1.5-second timeout), cached for 10 seconds.

## Routes (`backend/server.py`)

One `APIRouter` with a dependency that awaits `verify_proxy_request(request, "seance-familiar")` and raises 401 `{"error":"unauthorized"}` before the handler runs. It is included twice, at `""` and `"/api"`, because the gateway forwards `/apps/seance-familiar/api/<path>` to the backend as `/api/<path>` and the spec names the routes without the prefix. `/health` and `/api/health` are outside the router.

| Route | Body | Result |
|---|---|---|
| `GET /health` | | `{ok: true}` |
| `GET /status` | | `{connected, lastPoll, lastError, paused, jack, exchangeUrl, tokenSet, model, fallbackModel, ollamaHost, ollamaReachable}` |
| `GET /calls` | | `{pending: Call[], recent: Call[] (≤ 20, newest first)}` |
| `POST /calls/{id}/approve` | `{value?}` | `{call}`; 400 not an allowed value or no value for `NEEDS_YOU`; 404 unknown; 409 wrong status or paused; 410 `NOT_QUEUED`; 502 exchange error |
| `POST /calls/{id}/deny` | | `{call}`; 404 / 409 |
| `POST /pull-plugs` | | `{paused: true, closed}`; 502 with `paused: true` if the exchange call failed |
| `POST /resume` | | `{paused: false}` |
| `GET /config` | | public config |
| `PUT /config` | partial config | public config; 400 with the field on a bad value |
| `POST /test-model` | | `{ok, model, answer, ms}` or `{ok: false, reason}` |

## UI (`ui/src/App.tsx`)

- `useAppApi()` calls the backend through the gateway at `/apps/seance-familiar/api/<route>`, every 2 seconds for `/status` and `/calls`.
- `PageHeader` title "Séance Familiar · @wenn" (the configured jack) with the candle in `actions` while anything is pending.
- Status row: three pills (Séance Proxy connected / not connected, the model name with reachable / unreachable, last poll as "2 s ago").
- Pending cards (`Card`): caller, topic, the question, the draft as a chip; clicking a chip of another allowed answer selects it; `NEEDS_YOU` cards show "Pick the answer" and no draft. Bits left. `Btn primary` Approve (disabled until a value is chosen) and `Btn` Deny.
- `useNavBadge()` gets the pending count; `useNotify()` fires once per new pending call id.
- Recent list: decision badge, answer, time.
- Pull my plugs: a red switch (`Toggle` inside a red-bordered row) that opens an inline confirm ("Close every line into @wenn?" with **Pull my plugs** and **Cancel**); while paused, a **Resume** button.
- Settings card: inputs for each key; the token input is `type=password`, always empty, with "Saved" or "Not set" beside it; **Save** sends only changed fields; **Test model** shows the answer and time.
- Look: scoped CSS under `.sf-root` (dark surfaces, ecto `#8BFFCB`, brass `#D8B36A`), injected with one `<style>` element so the single `index.mjs` needs no separate CSS file. Candle flicker and lamp pulse are plain CSS animations turned off by `prefers-reduced-motion`.
- Build: `vite build` in library mode, entry `src/App.tsx`, format `es`, file `index.mjs`, externals `react`, `react-dom`, `react/jsx-runtime`, `lucide-react`, `/^@kirocrew\/app-sdk/`. `src/sdk.d.ts` declares the hooks and components used.

### Known gap in the starter manifest

`app.json` must keep its given content, and its `permissions.api` lists only `/api/status`. The SDK's scoped client refuses any path the manifest doesn't declare, so on a real gateway the page's calls to `/apps/seance-familiar/api/*` are refused until `"/apps/seance-familiar/api"` is added to `permissions.api` (the pattern Crew's built-in apps use). The UI shows that refusal as a plain message rather than failing silently. This is flagged in the README and the PR.

## Testing

- Exchange mocked with `respx` at `http://exchange.test`; Ollama mocked with `respx` at `http://ollama.test` (`POST /api/chat`), so the real `ollama` client and its error mapping are exercised.
- The app data directory is a `tmp_path` (`FAMILIAR_DATA_DIR`); the proxy secret is set with `KIROCREW_PROXY_SECRET` and tests sign requests with the same algorithm.
- Async tests use AnyIO's pytest plugin (shipped with FastAPI's dependency `anyio`).

## CI

A `familiar` job in the root `.github/workflows/ci.yml`: Python 3.12, `pip install "./seance-familiar[test]"`, `pytest` in `seance-familiar/`; Node 22, `npm --prefix seance-familiar/ui ci && npm --prefix seance-familiar/ui run build`; then `git diff --exit-code` and an untracked-file check on `seance-familiar/ui/dist/`.
