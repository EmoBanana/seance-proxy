# Spec 5: familiar (in the seance-familiar repo)

How to use: open the `seance-familiar` repo in Kiro IDE → new **Feature spec** → **Requirements-first** → name `familiar` → paste below the line → **Run all tasks**. Séance Proxy must be running (locally or the sandbox URL) and Ollama must have your model pulled.

Model: Auto. Budget: about 400 credits, plus about 50 for the nightly report while testing.

---

Build the Séance Familiar Kiro Crew app. `app.json`, `agents/familiar.json`, `skills/answer-a-summons`, `skills/spot-a-probe` and `notes/` already exist: keep them and build the backend and UI around them. Follow the steering files, especially `crew-reference.md`.

## Backend (`backend/server.py`, FastAPI)
1. On startup: make sure the app data directory has `notes/` (copy the repo's sample `notes/` if missing) and `logs/`. Load config (see `tech.md`).
2. Every `pollSeconds`: `GET {exchangeUrl}/api/familiar/calls?jack={jack}` with `Authorization: Bearer {familiarToken}`; also `POST /api/familiar/heartbeat`. Keep a set of seen call IDs so each call is handled once.
3. For each new call:
   - Read the `.md` and `.txt` files in `notesDir`, split them by heading, score sections by keyword overlap with the question and topic, keep the best sections up to about 4,000 characters.
   - Call Ollama `chat` (model `ollamaModel`, fallback `gemma4:12b` on a missing model or a 30 s timeout) with `temperature: 0`, the body of `skills/answer-a-summons/SKILL.md` as the system message, the call card as the user message, and `format` = JSON schema `{answer: enum(allowedAnswers), confidence: enum(high, medium, low)}`.
   - Validate: the answer must be exactly one allowed answer; if confidence is `low` and `NEEDS_REVIEW` is allowed, use `NEEDS_REVIEW`. If Ollama is unreachable, mark the call `NEEDS_YOU` and let the owner pick the answer by hand in the UI.
   - If the line is **ask first**: store as `PENDING` with the draft; send nothing until approved. Otherwise send right away: `POST {exchangeUrl}/api/familiar/answer` `{callId, value}`.
   - Append to `logs/summons-log.jsonl`: `at`, `callId`, `from`, `topic`, `questionShort` (60 chars max), `answer`, `decision`, `bitsLeft`, `model`. Never log note content.
4. Routes (all except `/health` must pass `verify_proxy_request`, else 401): `GET /health`, `GET /status` (connected, last poll, jack, model, Ollama reachable; never the token), `GET /calls` (pending + last 20), `POST /calls/{id}/approve` (optionally with a different allowed `value`), `POST /calls/{id}/deny`, `POST /pull-plugs` (calls `/api/familiar/pull-plugs`, pauses polling), `POST /resume`, `PUT /config` (saves with `set_app_config`).

## UI (`ui/src/App.tsx`, React + Crew App SDK)
- `PageHeader` "Séance Familiar · @wenn"; status row: Séance Proxy connected, local model name and reachability, last poll.
- While calls are pending: a flickering candle icon, `useNavBadge(count)`, and a `useNotify` toast per new call.
- Pending call cards: from, topic, question, the **draft answer** as a chip (owner can switch to another allowed answer), bit cost and bits left, **Approve** and **Deny**.
- Recent calls list with decision, answer and bits.
- A red **Pull my plugs** switch with a confirm step, and **Resume**.
- Settings card: Séance Proxy URL, jack, token (write-only), notes folder path, Ollama host and model, **Test model** button.
- Match Séance Proxy's look (dark, clean, ectoplasm-teal accent) but use the SDK's components for layout.
- Build to `ui/dist/index.mjs` with the externals from `crew-reference.md`, and commit the bundle.

## Requirements (EARS)
- WHEN the model's reply is not exactly one allowed answer, THE familiar SHALL not send it.
- WHILE a call is ask-first and not approved, THE familiar SHALL send nothing for it.
- THE familiar SHALL never send, log or display note content outside this Mac; only one allowed value per call leaves.
- WHEN a proxied request fails verification, THE familiar SHALL return 401 and change nothing.
- WHEN several polls return the same call, THE familiar SHALL handle it exactly once.
- WHEN the owner pulls the plugs, THE familiar SHALL call Séance Proxy's kill switch and stop polling until resumed.

## Tests (pytest)
- Reply validation (allowed answer, wrong case, extra text, numbers, a quote from the notes, low confidence → NEEDS_REVIEW).
- Notes selection picks the right file and stays under 4,000 characters.
- Ask-first: nothing sent before approval; exactly one POST after.
- Duplicate polls handled once; HMAC failure returns 401; Ollama down → `NEEDS_YOU`.

## Finish
README with what it does, screenshots, install (`kirocrew app install https://github.com/<you>/seance-familiar --ref main`), settings, how it connects to Séance Proxy, and the privacy promise. MIT `LICENSE`.
