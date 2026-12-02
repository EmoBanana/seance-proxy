---
inclusion: always
---

# Tech stack

- A Kiro Crew app: `app.json` at the root, `agents/`, `skills/`, `backend/`, `ui/`, `notes/` (sample notes). See `crew-reference.md` for verified Crew details.
- **Backend**: Python 3.12, FastAPI + uvicorn, `httpx` (calls to Séance Proxy), `ollama` Python package (local model), `kirocrew_client` (verify proxied requests, app data directory, app config). Declare dependencies in a root `pyproject.toml` so Crew's installer can `pip install .`. Read the port the gateway assigns from the environment (check the Crew backend docs for the variable name; fall back to 8787 locally).
- **Local model**: Ollama at `ollamaHost` (default `http://127.0.0.1:11434`), model `ollamaModel` (default `gemma4:26b`, fallback `gemma4:12b`). Always `temperature: 0` and `format` = JSON schema `{answer: enum(allowedAnswers), confidence: enum(high, medium, low)}`. The instructions are the body of `skills/answer-a-summons/SKILL.md`.
- **Config** (Crew app config, env vars as fallback): `exchangeUrl`, `jack` (default `@wenn`), `familiarToken`, `notesDir` (default: the app data directory's `notes/`, seeded from the repo's `notes/`), `ollamaHost`, `ollamaModel`, `pollSeconds` (2).
- **Logs**: `logs/summons-log.jsonl` in the app data directory. Log the question in at most 60 characters, never note content.
- **UI**: React + TypeScript, Vite library build to `ui/dist/index.mjs` (ES module). Externals: `react`, `react-dom`, `react/jsx-runtime`, `lucide-react`, `@kirocrew/app-sdk` and its subpaths. Don't npm-install the SDK; add a local type declaration. **Commit `ui/dist/index.mjs`.**
- **Tests**: pytest for the backend (mock Séance Proxy with `respx`, mock Ollama).
