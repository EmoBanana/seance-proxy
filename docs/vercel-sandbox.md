# Vercel sandbox

- On Vercel (`VERCEL` is set) with no `MODE`, the app runs as `MODE=sandbox`. SQLite is never opened there, even if `MODE=local` is set. `ollama` is never used there.
- With no `GEMINI_API_KEY` the rules provider answers. Set `GEMINI_API_KEY` (and optionally `LLM_PROVIDER=gemini`) to use Gemini.
- All `/api/*` endpoints are served by one catch-all route (`app/api/[[...path]]/route.ts`, table in `server/api/router.ts`), so Vercel builds one function and every endpoint shares one in-memory store per instance. To add an endpoint, add a row to `ROUTES`.
- `data/` and `vaults/` are read from disk at run time and are copied into the function with `outputFileTracingIncludes` in `next.config.mjs`.
- **Sandbox state resets on a cold start.** The store lives in memory. A new or additional serverless instance starts from the seed data, so lines, calls and quota counters are not shared between instances and are lost when an instance is recycled.
- `npm run test:vercel` builds the app, starts it with `VERCEL=1` and no `MODE`, and checks `/api/health` and `/api/state` return 200.
