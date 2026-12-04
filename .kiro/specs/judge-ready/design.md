# Design: judge-ready (spec 14)

## Rooms (`server/rooms.ts`)

```
request ──► dispatch (server/api/router.ts)
              │ resolveRoute: 404 / 405 here, before any room exists
              ▼
            AppSource.resolve(req, { create })
              ├─ local:   singleSource(getApp)  → the one app, no cookie
              └─ sandbox: roomSource(sandbox)    → seance_room cookie → Rooms.get(id)
              ▼
            handle(pick, () => app)  (handlers unchanged)
              ▼
            response (+ Set-Cookie when the room is new)
```

- `createRooms({ create, cap = 50, idleMs = 60 min, now, newId })`. A `Map<id, { app: Promise<App>, last }>`. Map order is insertion order and a used room is deleted and re-inserted, so the first key is always the least recently used. `get(id)` sweeps idle rooms (`now - last >= idleMs`), returns a known room and marks it used, or creates one under a fresh id and evicts from the front while `size > cap`. Evicted and expired rooms get `close()`. A room whose start fails is removed from the map. `peek(id)` returns a live room without creating one or marking it used.
- Ids: `randomBytes(16).toString("base64url")`, 22 characters. A cookie value that does not match `^[A-Za-z0-9_-]{22}$` counts as unknown.
- Cookie: `seance_room=<id>; Path=/; Max-Age=43200; HttpOnly; SameSite=Lax`, plus `; Secure` when `x-forwarded-proto` (first value) is `https`, or, with no such header, when the request URL is https. It is set only when a room is created.
- `createSandbox({ config, provider?, quota?, base?, now?, backend?, observer?, cap?, idleMs?, newId? })` builds the shared parts once: one provider (`selectProvider(config)` on first use, a failed selection is not cached) and one quota on the base clock (not a room's demo-offset clock). Every room is `createApp({ config, base, provider, quota })`.
- `lobby()`: one extra app outside the map. Only `/api/health` from a visitor without a live room uses it, so health checks never fill the map.
- `getSource()`: picked once per server instance from `MODE` and kept on `globalThis` (like `getApp`).

## `createApp` (`server/app.ts`)

- New `quota?: Quota` dependency. `provider` was already injectable.
- `reset()` clears the quota only when the app made its own. With a shared quota, a room reset (Start over, or the token-gated `/api/demo/reset`) never gives back model calls.

## Routing (`server/api/router.ts`, `server/api/index.ts`)

- `createDispatch(source)` resolves the route first, then the app (`create: false` for `health`), runs `handle(entry.pick, () => app)` and appends the room cookie. `dispatch = createDispatch(getSource)`. A failure to start a room is a 500 `INTERNAL` with no detail.
- `handle(pick, appOf = getApp)`: the extra argument is the only change to handlers.
- New route `POST demo/fresh` → `admin.demoFresh`: 403 `SANDBOX_ONLY` unless `config.mode === "sandbox"`, else `app.reset()` and `{ ok: true }`. The router has already picked the caller's room, so only that room is reset.

## Start over (client)

- `lib/api.ts`: `demoFresh()` posts `/api/demo/fresh` with no viewer header.
- `GuidedDemo` gets `mode` and `onFresh`. In sandbox mode Start over disables itself, calls `demoFresh()`, then clears the guided state (`{ rung: [], since: now() }`) and the More-to-try ticks, and calls `onFresh()`. If the call fails, the error shows in the existing alert and the tour stays where it was. In local mode Start over only clears the guided state, as before.
- `SeanceProvider` (`lib/seance-context.tsx`) enables the model poll once the first state answer has arrived, so the room cookie is in place before any other request.
- `TryDrawer` passes `mode` and `onFresh` through. The calls page bumps a `round` counter that is part of the feed poll key, so the old feed is dropped at once and the reset one is fetched. It also clears the composer's local results and refreshes the state.

## Accessibility

- `e2e/a11y.spec.ts`: one test per page, `AxeBuilder.withTags(["wcag2a", "wcag2aa"])`, logs every violation as `[axe] <route> <id> <impact> <n> node(s), first: <target>` and fails on serious or critical ones.
- axe reports no violations on `main`. Its colour-contrast check marks text on gradients (walnut grain, the board face) and under text shadows (the breathing h1s) as "incomplete", so those were measured by hand in the browser (computed colour, nearest background, opacity of every ancestor). Only one pair fails: callers without a cord to the focused agent sit at 55% opacity on the cord board, which puts their 10.5px muted sub-label at 3.21:1. `callerDim` now uses `CALLER_DIM = 0.75`, the same as the other dimmed plates (4.92:1; 0.7 would give 4.43:1). No colour token changes.
- `lib/contrast.test.ts` checks gilt, muted and body text on a nameplate at `CALLER_DIM` over the board face, since axe cannot.

## The front door

- `README.md` committed exactly as attached.
- `git mv README-START-HERE.md docs/build-kit/README-START-HERE.md`, `git mv submission docs/build-kit/submission`. Nothing in scripts, CI or config refers to either path. Older specs that mention `submission/` describe history and stay as they are.

## Known limits

- Rooms live in one server instance's memory. On a serverless host a request that lands on another instance finds no room and gets a fresh one (before this spec it got that instance's shared store).
- Before the first cookie exists, parallel requests would each open a room. `SeanceProvider` therefore starts the model poll only after the first state answer (which carries the cookie), and every page poll already waits for state. A first visit to any of the eight pages opens exactly one room (measured in the browser).
- An API client that does not keep cookies (a familiar, an MCP client) gets a fresh room per request in sandbox mode.

## The no-sideways e2e
- `e2e/no-sideways-scroll.spec.ts` used to get a real Ledger table only because `attack-path.spec.ts` ran earlier on the same shared store. With rooms its context starts empty, so it now rings attack step 1 first and asserts the `/audit` table is visible before measuring. It passes on its own as well as in the full run.
