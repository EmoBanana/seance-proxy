# Vercel sandbox

- On Vercel (`VERCEL` is set) with no `MODE`, the app runs as `MODE=sandbox`. SQLite is never opened there, even if `MODE=local` is set. `ollama` is never used there.
- With no `GEMINI_API_KEY` the rules provider answers. Set `GEMINI_API_KEY` (and optionally `LLM_PROVIDER=gemini`) to use Gemini.
- All `/api/*` endpoints are served by one catch-all route (`app/api/[[...path]]/route.ts`, table in `server/api/router.ts`), so Vercel builds one function and every endpoint shares one in-memory store per instance. To add an endpoint, add a row to `ROUTES`.
- `data/` and `vaults/` are read from disk at run time and are copied into the function with `outputFileTracingIncludes` in `next.config.mjs`.
- **Rooms survive any instance.** Each visitor's room lives in the instance's memory and, on Vercel, also in the [Runtime Cache](https://vercel.com/docs/caching/runtime-cache) (`server/room-cache.ts`), which every instance of the project's functions shares. After a request changes a room, its snapshot (`{ v: 1, rev, epoch, clockOffsetMs, collections }`, under `seance:room:<room id>`, TTL 3,600 s) is written before the response. An instance that does not know the room, or knows an older `rev`, rebuilds it from the snapshot with the same id and epoch, so the cookie and the guided tour carry on. The snapshot holds the store's collections only: no vault file contents and no secret values. A cache error counts as a miss and is logged; it never fails a request. `SEANCE_ROOM_CACHE=off` turns the cache off.
- `vercel.json` turns on Fluid compute, so concurrent requests share an instance where Vercel can.
- The quota counters stay per instance, and a room the Runtime Cache has evicted (it is regional and ephemeral) starts again from the seed, with the tour's restart notice.
- `npm run test:vercel` builds the app, starts it with `VERCEL=1` and no `MODE`, and checks `/api/health` and `/api/state` return 200.
