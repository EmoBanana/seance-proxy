# Requirements: familiar (spec 5 · Séance Familiar, a Kiro Crew app)

Séance Familiar is Wenn's familiar on the Séance Proxy switchboard. A colleague tags `@wenn` in Slack, the exchange queues the call, this app's backend reads Wenn's notes on this Mac and asks a local Gemma model through Ollama for exactly one allowed answer, Wenn approves ask-first calls on the Familiar page, and one value goes back. Notes never leave the Mac.

Source: `prompts/spec-5-familiar.md` and the brief this spec was written from. Steering: `.kiro/steering/product.md`, `tech.md`, `crew-reference.md`.

Boundaries: the starter files (`app.json`, `agents/familiar.json`, both skills, `notes/`, steering and hooks) keep their given content. This folder is the app's repo root; nothing here reaches outside it.

## Glossary
- **Exchange**: Séance Proxy, which queues calls for the familiar and exposes the familiar API.
- **Call**: one queued question for the jack: `callId`, `caller`, `topic`, `question`, `allowedAnswers`, `askFirst`, `bitsLeft`, `queuedAt`, optional `expiresAt`.
- **Draft**: the answer the local model chose for a call, before it is sent.
- **Gateway**: the Kiro Crew gateway that starts the backend and reverse-proxies the UI's requests to it, signing each one.
- **Owner**: Wenn, the person whose notes and jack these are.

## R1. Startup and config
1. WHEN the backend starts, THE familiar SHALL make sure the app data directory has `notes/` and `logs/`, copying the repo's `notes/` into it when `notes/` is missing.
2. THE familiar SHALL load `exchangeUrl` (default `http://localhost:3000`), `jack` (`@wenn`), `familiarToken` (empty), `notesDir` (the app data directory's `notes/`), `ollamaHost` (`http://127.0.0.1:11434`), `ollamaModel` (`gemma4:26b`) and `pollSeconds` (2) from the Crew app config, using environment variables when a key is absent there.
3. THE backend SHALL listen on the port in the `PORT` environment variable the gateway assigns, and on 8787 when it is unset.
4. THE repo SHALL declare the backend's dependencies in a root `pyproject.toml` that `pip install .` accepts.

## R2. Polling
1. WHILE the familiar is not paused and has a token, THE familiar SHALL send `POST {exchangeUrl}/api/familiar/heartbeat` and then `GET {exchangeUrl}/api/familiar/calls?jack={jack}` every `pollSeconds`, with `Authorization: Bearer {familiarToken}`.
2. WHEN several polls return the same call, THE familiar SHALL handle it exactly once.
3. WHEN the exchange answers 401, THE familiar SHALL report itself not connected with a plain reason and keep polling.

## R3. Picking notes
1. WHEN a new call arrives, THE familiar SHALL read the `.md` and `.txt` files in `notesDir`, split them by heading and score each section by keyword overlap with the question and topic.
2. THE familiar SHALL keep the best-scoring sections, at most 4,000 characters in total.

## R4. Asking the local model
1. THE familiar SHALL call Ollama `chat` with `ollamaModel`, `temperature: 0`, the body of `skills/answer-a-summons/SKILL.md` as the system message, the call card as the user message and `format` = the JSON schema `{answer: enum(allowedAnswers), confidence: enum(high, medium, low)}`.
2. WHEN `ollamaModel` is missing or does not answer within 30 seconds, THE familiar SHALL retry once with `gemma4:12b`.
3. WHEN the model's reply is not exactly one allowed answer, THE familiar SHALL not send it.
4. WHEN the confidence is `low` and `NEEDS_REVIEW` is allowed, THE familiar SHALL use `NEEDS_REVIEW`.
5. WHEN Ollama is unreachable, or no valid reply comes back, THE familiar SHALL mark the call `NEEDS_YOU` so the owner picks the answer by hand.

## R5. Sending
1. WHILE a call is ask-first and not approved, THE familiar SHALL send nothing for it and SHALL keep it `PENDING` with its draft.
2. WHEN a call is not ask-first and has a valid draft, THE familiar SHALL send it at once with `POST {exchangeUrl}/api/familiar/answer` `{callId, value}`.
3. WHEN the owner approves a call, THE familiar SHALL send exactly one answer: the draft or a different allowed value the owner chose.
4. WHEN the owner denies a call, THE familiar SHALL send nothing for it.
5. WHEN the exchange answers 404 `NOT_QUEUED`, THE familiar SHALL mark the call expired and not retry it.
6. THE familiar SHALL never send, log or display note content outside this Mac. Only one allowed value per call leaves.

## R6. The call log
1. WHEN a call is sent, denied or expires, THE familiar SHALL append one JSON line to `logs/summons-log.jsonl` with `at`, `callId`, `from`, `topic`, `questionShort` (at most 60 characters), `answer`, `decision`, `bitsLeft` and `model`.
2. THE log SHALL never hold note content.

## R7. Routes
1. WHEN a proxied request fails `verify_proxy_request(request, "seance-familiar")`, THE familiar SHALL return 401 and change nothing. `/health` is the only route without the check.
2. THE backend SHALL serve `GET /health`, `GET /status`, `GET /calls`, `POST /calls/{id}/approve`, `POST /calls/{id}/deny`, `POST /pull-plugs`, `POST /resume`, `GET /config`, `PUT /config` and `POST /test-model`, both at the root and under `/api` (the prefix the gateway forwards).
3. `GET /status` SHALL return whether the exchange is connected, the last poll, the jack, the model and whether Ollama is reachable, and SHALL never return the token.
4. `GET /calls` SHALL return the pending calls and the last 20 handled calls.
5. `PUT /config` SHALL validate the values and save them with `set_app_config`. The token is write-only.
6. `POST /test-model` SHALL make one small schema-forced call to Ollama.

## R8. Pull my plugs
1. WHEN the owner pulls the plugs, THE familiar SHALL call `POST {exchangeUrl}/api/familiar/pull-plugs` and stop polling until resumed.
2. WHILE paused, THE familiar SHALL send no answers.
3. WHEN the owner resumes, THE familiar SHALL poll again.

## R9. The Familiar page
1. THE page SHALL show a `PageHeader` reading "Séance Familiar · @wenn" (the configured jack).
2. THE page SHALL show a status row: Séance Proxy connected, the local model's name and whether it is reachable, and the last poll.
3. WHILE calls are pending, THE page SHALL show a flickering candle, set the nav badge to the count and raise a toast for each new call.
4. Each pending call card SHALL show the caller, topic, question, the draft answer as a chip the owner can switch to another allowed answer, bits left, **Approve** and **Deny**.
5. THE page SHALL list recent calls with decision, answer and time.
6. THE page SHALL offer a red **Pull my plugs** switch with a confirm step, and **Resume**.
7. THE page SHALL offer a settings card: Séance Proxy URL, jack, token (write-only), notes folder path, Ollama host and model, and a **Test model** button.
8. THE page SHALL be dark, with an ecto-teal accent (`#8BFFCB`) and brass (`#D8B36A`), and use the SDK's components for layout.
9. THE UI SHALL build with Vite in library mode to `ui/dist/index.mjs` with React, ReactDOM, `react/jsx-runtime`, `lucide-react` and `@kirocrew/app-sdk` (and subpaths) external, and the bundle SHALL be committed.

## R10. Tests and docs
1. pytest SHALL cover reply validation, note selection, ask-first sending, duplicate polls, HMAC failure, Ollama down and Pull my plugs, with `respx` for the exchange and a mocked Ollama.
2. The README SHALL explain what the app does, the privacy promise, install, settings (`familiarToken` equals `FAMILIAR_TOKEN_WENN` in Séance Proxy's `.env`), how it connects to Séance Proxy, and show a screenshot rendered with a local harness that mocks the SDK.

## R11. Spec 5.1: permissions and a live run
1. THE manifest SHALL list `"/apps/seance-familiar/api"` in `permissions.api`, so the page can reach its own backend through the gateway. Nothing else in the manifest changes.
2. WHEN `SEANCE_LIVE_URL` is set, `backend/tests/test_live_exchange.py` SHALL drive the real familiar backend against that running exchange with only Ollama mocked. It SHALL show that an ask-first call from Ana to `@wenn` waits as `PENDING` with a draft, that approving sends exactly one value, that the exchange then reports the call delivered with that value, and that a call on a line that doesn't ask first is sent at once.
3. THE live test SHALL set up any line it needs through the exchange's API, never by editing the exchange's code or data.
4. CI SHALL start the exchange (`MODE=local`, `LLM_PROVIDER=rules`, a temp `DB_PATH`, `FAMILIAR_TOKEN_WENN`) in the `familiar` job and run the live test.
