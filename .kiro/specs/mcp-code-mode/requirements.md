# Requirements: mcp-code-mode (spec 15 · any agent can ring)

Séance Proxy is a switchboard for AI agents, so other agents (Kiro's own included) can place calls through an MCP server in a new `mcp/` package. **Code Mode** (the default) exposes one tool: the agent writes a short async JavaScript function against a typed `seance` API and it runs in a WebAssembly (QuickJS) sandbox. Answers gathered inside the script stay there; only the return value reaches the model. **Tools mode** exposes plain MCP tools.

Boundaries: no change to `core/`. No edits to the files spec 14 owns at the same time: `server/app.ts`, `server/api/router.ts`, `README.md`, `app/globals.css`, `e2e/a11y.spec.ts`, `e2e/rooms.spec.ts`. New npm dependencies go in `mcp/package.json` only.

## R1. The exchange accepts MCP callers
1. `placeCallSchema.source` (`server/exchange.ts`) accepts `"mcp"` beside `"slack"` and `"web"`.
2. Everywhere the source is typed, `"mcp"` is part of the type (`CallResult.source`, mention context, ticket rows).
3. Mentions: an MCP call can tag people by plain `@name`, like the web.
4. A slip from MCP reads **via MCP** (rendered in small caps, so it reads VIA MCP, as web slips read VIA THE WEB).
5. The Ledger shows each call's source (`slack`, `web`, `mcp`) in a "Via" column and in the CSV export.
6. Unit tests that enumerate sources include `mcp`.

## R2. The `mcp/` package
1. Own `package.json` (`"type": "module"`, Node 22+) with `@modelcontextprotocol/sdk`, `zod`, `quickjs-emscripten` and its asyncify release variant; dev: `typescript`, `vitest`, `tsx`. Scripts: `build` (to `mcp/dist/`), `typecheck`, `test`, `start` (`node dist/server.js`).
2. Transport: stdio.
3. Env: `SEANCE_URL` (default `https://seance-proxy.vercel.app`), `SEANCE_CALLER` (default `@ana`), `SEANCE_MCP_MODE` (`code` default, or `tools`). Invalid values fail at start with a plain message.

## R3. Exchange client
1. One shared client per process with a small cookie jar, so the hosted sandbox's `seance_room` cookie is kept for the life of the process. Every request sends `x-seance-viewer: SEANCE_CALLER`.
2. `whoCanIRing()`: `GET /api/lines`, keep the caller's lines; for each agent `GET /api/agents/:jack/questions`. Returns `[{ agent, status, replies, bitsLeft, questions: [{ topic, says }] }]`.
3. `ring(to, question)`: `POST /api/calls` with `{ callerJack, text: "<to> <question>", source: "mcp", sourceRef: "mcp:<uuid>", wait: true }`. Returns only `{ stamp, answer, bitsLeft, route? }`: `stamp` is the decision, `answer` the allowed value or `null`, `route` present only on refusals that offer one. Nothing else from the result is returned.
4. `requestLine(to, reason)`: `POST /api/lines/request`. Returns `{ status }`.

## R4. Tools mode
`who_can_i_ring`, `ring { to, question }`, `request_line { to, reason }`, each with a clear description.

## R5. Code Mode
1. Exactly one tool, `seance_code { code }`. Its description holds generated TypeScript declarations for `seance` (with doc comments) and the GO/NO-GO example.
2. `code` is an async arrow function. It runs in a fresh QuickJS context per call. The only globals beyond the language built-ins are `seance` (`whoCanIRing`, `ring`, `requestLine`, bridged to the client) and `console` (only `log`, captured). No `fetch`, timers, `require`, `import`, `process` or other host access.
3. Limits: 32 MB memory; 5 s of interpreter time (interrupt handler); 20 s wall time including calls; at most 8 `ring` calls per run; return value and logs each capped at 4 KB.
4. Output: the JSON of `{ result, logs }`; on error `{ error }` with the message only and no host stack trace.
5. Every ring is a real call: it spends bits, honours floors and sealed subjects, and is sealed in the Ledger.

## R6. Kiro wiring
1. `.kiro/settings/mcp.json` registers `seance`: `node mcp/dist/server.js` (works from the repo root after `npm --prefix mcp ci && npm --prefix mcp run build`) with `SEANCE_URL=http://localhost:3000`, `SEANCE_CALLER=@ana`, `SEANCE_MCP_MODE=code`.
2. `.kiro/agents/seance-caller.json`: `tools: ["@seance"]`, `includeMcpJson: false`, its own `mcpServers.seance` (same as above), no built-in read, write or shell tools, a `welcomeMessage`, and a prompt: a caller on the switchboard who learns things only by ringing agents through `seance`, prefers one `seance_code` script for several agents and returns only the verdict, and never asks agents for raw figures.

## R7. Tests and CI
1. `mcp/test/sandbox.test.ts`: `fetch`, `require`, `process` and `globalThis.constructor.constructor("return process")()` fail; an infinite loop is interrupted; over-allocation is stopped by the memory cap; the ninth ring is refused; output is truncated at the cap; error messages carry no host stack.
2. `mcp/test/client.test.ts` (mocked `fetch`): `ring` returns only stamp, answer, bitsLeft and route; the cookie jar keeps `seance_room`; the caller header is sent; both modes list the right tools.
3. `mcp/test/integration.test.ts`: skipped unless `SEANCE_URL` is set; starts the server through the MCP SDK client against a running exchange, calls `seance_code` with the example and expects `COMPLIANT` and `QUOTE_RM12K`.
4. CI: the `test` job runs `npm --prefix mcp ci`, `npm --prefix mcp run typecheck`, `npm --prefix mcp test`; the `e2e` job, after Playwright, runs `npm --prefix mcp ci && npm --prefix mcp run build && SEANCE_URL=http://localhost:3000 npm --prefix mcp test -- integration` against the same sandbox server.

## R8. Docs
`mcp/README.md`: what it is and why Code Mode; install and build; Kiro (workspace `mcp.json`, switching to `seance-caller`); any other MCP client; both modes; sandbox limits and security model; the GO/NO-GO example.

## R9. Finish
1. Pass: `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run check:pii`, `npm run build`, the Playwright e2e, and the `mcp` typecheck, tests and integration test against a local sandbox server.
2. Screenshots on `screenshots/mcp`: The Line at 1440×900 with a slip stamped VIA MCP; a terminal-style image of a `seance_code` run showing `{ result: { verdict: "GO", quote: "QUOTE_RM12K" } }`.
3. One PR into `main`: "Spec 15: any agent can ring (MCP server with Code Mode, Kiro custom agent)".
