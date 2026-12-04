# Tasks: familiar (spec 5)

Every task is required. Tests mock Séance Proxy with `respx` and never need a running Ollama.

- [x] 1. Starter files match `familiar-starter-files.md` exactly (`app.json`, `agents/familiar.json`, both skills, `notes/`, steering, hooks)
- [x] 2. Scaffold: `pyproject.toml` (deps, `test` extra, only the `backend` package, pytest config), `.gitignore`, `backend/__init__.py`
  - _Requirements: R1.4_
- [x] 3. `backend/crew.py`: `verify_proxy_request`, `get_app_data_dir`, `get_app_config`, `set_app_config`, with `kirocrew_client` when importable
  - _Requirements: R1.2, R7.1, R7.5_
- [x] 4. `backend/config.py`: defaults, env fallbacks, validation, public view without the token
  - _Requirements: R1.2, R7.3, R7.5_
- [x] 5. `backend/notes.py`: read, split by heading, score, select ≤ 4,000 characters
  - _Requirements: R3_
- [x] 6. `backend/model.py`: schema, call card, Ollama call with fallback and timeout, `validate_reply`, low confidence → `NEEDS_REVIEW`
  - _Requirements: R4_
- [x] 7. `backend/exchange.py`: heartbeat, calls, answer (`NOT_QUEUED`), pull-plugs, 401
  - _Requirements: R2.1, R5.2, R5.5, R8.1_
- [x] 8. `backend/familiar.py`: seen ids, records, poll loop, handle, approve/deny, pause/resume, expiry, log
  - _Requirements: R2, R5, R6, R8_
- [x] 9. `backend/server.py`: startup (data dirs, seed notes, config), lifespan poller, verified routes at `/` and `/api`, `PORT` with 8787 fallback
  - _Requirements: R1, R7_
- [x] 10. Tests: reply validation (allowed; wrong case, extra text, number, a quote from the notes; low → `NEEDS_REVIEW`)
  - _Requirements: R4.3, R4.4_
- [x] 11. Tests: note selection picks the right file and stays under 4,000 characters
  - _Requirements: R3_
- [x] 12. Tests: ask-first sends nothing before approval and exactly one POST after; non-ask-first sends at once; approve with another allowed value; refuse a value that isn't allowed
  - _Requirements: R5_
- [x] 13. Tests: duplicate polls are handled once
  - _Requirements: R2.2_
- [x] 14. Tests: an HMAC failure returns 401 and changes nothing (missing, wrong, stale, tampered body); `/health` stays open
  - _Requirements: R7.1_
- [x] 15. Tests: Ollama down → `NEEDS_YOU`; missing model falls back to `gemma4:12b`; the request is schema-forced at temperature 0
  - _Requirements: R4.1, R4.2, R4.5_
- [x] 16. Tests: Pull my plugs calls the kill switch and stops polling; resume polls again
  - _Requirements: R8_
- [x] 17. Tests: the log has the fields, a short question and no note content; `/status` never returns the token; config validation
  - _Requirements: R6, R7.3, R7.5_
- [x] 18. UI scaffold: `ui/package.json`, `vite.config.ts`, `tsconfig.json`, `src/sdk.d.ts`, `.gitignore`
  - _Requirements: R9.9_
- [x] 19. UI: `src/api.ts`, `src/style.ts`, `src/App.tsx` (header, status row, candle, badge, toasts, pending cards, recent list, Pull my plugs, settings)
  - _Requirements: R9_
- [x] 20. Build and commit `ui/dist/index.mjs`
  - _Requirements: R9.9_
- [x] 21. Harness: `ui/harness/` mocks the SDK and backend, shows a pending call with its draft; screenshot
  - _Requirements: R10.2_
- [x] 22. README: what it does, privacy promise, install, settings, connecting to Séance Proxy, screenshot, the manifest permission gap
  - _Requirements: R10.2_
- [x] 23. Checks: pytest, UI typecheck and build, bundle matches a fresh build

## Spec 5.1

- [x] 24. Add `"/apps/seance-familiar/api"` to `permissions.api` in `app.json`; drop the README warning and the design's "known gap" note
  - _Requirements: R11.1_
- [x] 25. `backend/tests/test_live_exchange.py`: skipped without `SEANCE_LIVE_URL`; Ana's ask-first call → `PENDING` with draft → approve → one answer POST → exchange `DELIVERED` with that value; Ben's line (opened through `POST /api/lines` as `@wenn` if missing) → sent at once
  - _Requirements: R11.2, R11.3_
- [x] 26. Fix found in the live run: the exchange's `result.bits` is the charge for the answer, not the bits left; keep it as `bitsCharged` and leave `bitsLeft` as the call reported it
- [x] 27. CI: build and start the exchange in the `familiar` job and run the live test
  - _Requirements: R11.4_
- [x] 28. Checks: familiar tests, the live run against a local exchange, UI build check, root typecheck and test
