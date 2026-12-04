# Séance Familiar

A Kiro Crew app that answers for you on the [Séance Proxy](https://github.com/EmoBanana/seance-proxy) switchboard.

> The maintained app is [EmoBanana/seance-familiar](https://github.com/EmoBanana/seance-familiar). This folder in Séance Proxy is the snapshot it was first published from (commit `8a2aba5`), plus two later backports: `requirements.txt` and Gemma answering without thinking. Newer work, such as the simpler Familiar page, is only in the app's repo.

When a colleague tags `@wenn` in Slack, Séance Proxy queues the call for your familiar. The familiar's backend, running on your Mac, reads your notes folder and asks a local Gemma model (through Ollama) for exactly one of the call's allowed answers. For "ask first" lines the draft waits on the Familiar page until you press **Approve** or **Deny**. Then one value goes back.

![The Familiar page with a pending call and its draft answer](https://raw.githubusercontent.com/EmoBanana/seance-proxy/screenshots/familiar/familiar.png)

*Rendered with the local harness in `ui/harness/`, which mocks the Crew SDK and the backend. Inside Crew the SDK's own components draw the cards and buttons.*

## The privacy promise

Your notes are read only by a model running on your own Mac. The only thing that crosses the wire is one allowed answer per call.

- Note text goes to Ollama on `ollamaHost` (by default `127.0.0.1`) and nowhere else. It is never logged, never sent to Séance Proxy and never returned by any backend route.
- The model's reply is forced into a JSON schema whose answer is an enum of the allowed answers, and the backend checks it again: anything other than exactly one allowed answer is not sent.
- `logs/summons-log.jsonl` holds who called, the topic, the first 60 characters of the question, the answer sent and the decision. No note content.
- The nightly `familiar` agent (a Crew schedule, which uses Kiro credits) reads only that log. It never sees your notes.

## Install

You need Kiro Crew 0.13.0 or later, Python 3.12 and [Ollama](https://ollama.com) with a Gemma model pulled:

```bash
ollama pull gemma4:26b      # or gemma4:12b, the fallback
kirocrew app install https://github.com/EmoBanana/seance-familiar --ref main
```

Enable the app in the dashboard. Crew installs the backend's dependencies from requirements.txt (pip install --target into the app's own folder) the first time it starts the backend. It starts `backend/server.py` on the port it assigns in `PORT`, and serves the committed `ui/dist/index.mjs` as the **Séance Familiar** page.

## Settings

Set these on the Familiar page (saved to the Crew app config). Environment variables are the fallback.

| Setting | Env fallback | Default | |
|---|---|---|---|
| `exchangeUrl` | `FAMILIAR_EXCHANGE_URL` | `http://localhost:3000` | Séance Proxy's address |
| `jack` | `FAMILIAR_JACK` | `@wenn` | Your personal jack |
| `familiarToken` | `FAMILIAR_TOKEN` | (none) | **Must equal `FAMILIAR_TOKEN_WENN` in Séance Proxy's `.env`.** Write-only: the page never shows it again |
| `notesDir` | `FAMILIAR_NOTES_DIR` | the app data folder's `notes/` | Seeded with the sample notes in `notes/` on first start. Point it at your own folder of `.md` and `.txt` files |
| `ollamaHost` | `OLLAMA_HOST` | `http://127.0.0.1:11434` | |
| `ollamaModel` | `FAMILIAR_OLLAMA_MODEL` | `gemma4:26b` | Falls back to `gemma4:12b` when the model is missing or takes over 30 seconds |
| `pollSeconds` | `FAMILIAR_POLL_SECONDS` | `2` | 1 to 60 |

**Test model** sends one tiny schema-forced question to Ollama and shows the answer and how long it took.

## How it connects to Séance Proxy

All requests carry `Authorization: Bearer {familiarToken}`.

1. Every `pollSeconds` the backend sends `POST /api/familiar/heartbeat` (Séance Proxy shows the familiar online for 60 seconds), then `GET /api/familiar/calls?jack=@wenn`.
2. Each new call is handled once. The backend picks the best note sections (by keyword overlap with the question and topic, at most 4,000 characters) and asks the local model.
3. A line that doesn't ask first is answered at once with `POST /api/familiar/answer {callId, value}`. An ask-first call waits as a card with its draft; you can switch to another allowed answer before approving. If Ollama is unreachable or gives no valid answer, the card says **Pick the answer** and you choose by hand.
4. **Pull my plugs** (with a confirm step) calls `POST /api/familiar/pull-plugs`, which closes every line into your jack, and stops polling and sending until you press **Resume**.

Séance Proxy has already applied sealed subjects, your consent to each line, repeats and the probe detector before a call reaches the familiar.

## Develop

```bash
python3.12 -m pip install ".[test]"
python -m pytest -q backend          # backend tests (Séance Proxy and Ollama mocked with respx)
npm --prefix ui ci
npm --prefix ui run build            # ui/dist/index.mjs, committed
npm --prefix ui run harness          # the page with the SDK mocked, at http://localhost:5174
FAMILIAR_DATA_DIR=./data python backend/server.py   # backend on :8787 (PORT overrides)
```

### Live run against Séance Proxy

`backend/tests/test_live_exchange.py` drives the real backend against a running exchange; only Ollama is mocked. It is skipped unless `SEANCE_LIVE_URL` is set. From a Séance Proxy checkout:

```bash
npm ci && npm run build
MODE=local LLM_PROVIDER=rules DB_PATH=$(mktemp -d)/seance.db FAMILIAR_TOKEN_WENN=live-test-token npm start &
SEANCE_LIVE_URL=http://localhost:3000 SEANCE_LIVE_TOKEN=live-test-token python -m pytest -q backend/tests/test_live_exchange.py
```

It checks the following:
- An ask-first call from Ana waits as `PENDING` with a draft.
- Approving it sends exactly one value, and the exchange then reports it `DELIVERED` with that value.
- A call from Ben on a line that doesn't ask first is answered at once.

It opens Ben's line through the exchange's own API if it is missing.

Every backend route except `/health` requires the Crew gateway's HMAC signature (`X-KiroCrew-Proxy`) and returns 401 otherwise. Routes answer both at `/<route>` and `/api/<route>`, the path the gateway forwards. The spec is in `.kiro/specs/familiar/`.

## License

MIT
