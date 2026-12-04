# Design: mcp-code-mode (spec 15)

## Overview

```mermaid
flowchart LR
  A[Agent / MCP client] -- stdio --> S[mcp/dist/server.js]
  S -- tools mode --> C[SeanceClient]
  S -- code mode: seance_code --> Q[QuickJS sandbox, fresh per call]
  Q -- seance.ring / whoCanIRing / requestLine --> C
  C -- HTTPS, x-seance-viewer, cookie jar --> X[Exchange /api]
  X --> L[(Ledger: every ring is a real call, source mcp)]
```

The exchange is the only thing the sandbox can reach, and it reaches it only through three bridged functions whose arguments are validated on the host and whose results are reduced to a few fields.

## Exchange changes (no `core/`, no spec-14 files)
- `server/types.ts`: `CALL_SOURCES = ["slack", "web", "mcp"] as const`, `type CallSource`. `CallResult.source: CallSource`.
- `server/exchange.ts`: `source: z.enum(CALL_SOURCES)`.
- `server/mentions.ts`: `MentionContext.source: CallSource`; plain `@name` for people works for any source except Slack (Slack uses `<@U…>`), so MCP callers can ring `@wenn`.
- `server/api/admin.ts` (`GET /api/audit`): each ticket row gets `source`, looked up from the call result named by `payload.callId`. It only says which channel placed the call.
- `lib/types.ts`: `TicketRow.source?: CallSource`.
- `components/calls/call-card.tsx`: `sourceLabel(source)` → "via Slack" / "via the web" / "via MCP"; icon `Hash` / `Globe` / `Bot`; aria-label "Slack" / "Web" / "MCP". The tag is set in Cormorant SC, so it reads VIA MCP.
- `components/audit/audit-table.tsx`: a "Via" column after Time showing `t.source ?? "—"`. `lib/audit.ts` `toCsv` gains a `via` column after `time`.

## `mcp/` package
```
mcp/
  package.json  tsconfig.json  tsconfig.build.json  vitest.config.ts  README.md  .gitignore
  src/config.ts     env → { url, caller, mode }, zod-validated
  src/cookies.ts    CookieJar: Set-Cookie in, Cookie header out
  src/client.ts     createSeanceClient({ url, caller, fetch? }) → SeanceClient
  src/api.ts        the seance API as data → generated .d.ts text, the example, tool descriptions
  src/sandbox.ts    runCode(code, api, limits?) → { result, logs } | { error }
  src/tools.ts      createSeanceServer({ mode, client }) → McpServer
  src/server.ts     entry: config → client → server → StdioServerTransport
  test/sandbox.test.ts  test/client.test.ts  test/integration.test.ts
```

### Config
`SEANCE_URL` must be an `http(s)` URL (trailing slash dropped). `SEANCE_CALLER` must match `^@[A-Za-z0-9_-]{1,40}$`. `SEANCE_MCP_MODE` is `code` or `tools`. A bad value exits with a one-line message on stderr (stdout belongs to the MCP protocol).

### Client
- One `fetch` wrapper: `redirect: "error"` (cookies and the viewer header never follow a redirect elsewhere), `x-seance-viewer`, `accept: application/json`, a `Cookie` header from the jar, a 30 s timeout combined with the caller's `AbortSignal`. Every response's `Set-Cookie` lines (`headers.getSetCookie()`) go into the jar; `Max-Age<=0` or a past `Expires` deletes.
- Errors: a non-2xx reply throws `SeanceError(code, message)` built from the exchange's JSON `{ error, message }` (already redacted by the exchange), capped at 300 characters. Network failures become "Could not reach the exchange." with no cause chain.
- `whoCanIRing()`: lines where `from === caller`; questions fetched once per agent (404 → `[]`, for familiars). `{ agent: l.to, status, replies: allowedAnswers, bitsLeft, questions: [{ topic, says }] }`.
- `ring(to, question)`:
  - `to` must be a jack; `question` 1-1900 characters and must not tag anyone (`@name` or `<@U…>`), so one ring is exactly one call and cannot fan out to other agents past the ring cap.
  - Result: the first result for `to` (else the first). `stamp = decision`, except a pending call still at `CONNECT` reads `PENDING`. `answer = value` when the decision is `DELIVERED`, `REPEAT`, `ALREADY_KNOWN` or `DUPLICATE`, else `null` (a sealed reply is not an answer). `bitsLeft` string or `null`. `route` only when the result has `routes`: the access-request link if configured, else the absolute Switchboard link to request a line.
- `requestLine(to, reason)`: topics are the agent's question topics (unique, at most 20) or `["general"]`, answers `YES, NO`, 4 bits a week; the owner can only tighten when approving. `{ status: line.status }`; a 403/404/409 reply returns `{ status: <error code> }` (for example `LINE_EXISTS`).

### `api.ts`: one description of the API
An array of `{ name, doc, params: [{ name, type, doc }], returns, returnsDoc }` plus the result interfaces (`Agent`, `Ring`, `LineRequest`) with per-field docs. `declarations()` renders them as `declare const seance: { … }` with `/** */` comments; the `seance_code` description is the intro, the declarations, the limits and the example. Tests check every function and field appears.

### Sandbox (`runCode`)
- **Fresh everything per call**: a new WebAssembly module from the asyncify release variant (`newQuickJSAsyncWASMModuleFromVariant(@jitl/quickjs-wasmfile-release-asyncify)`, about 5 ms), one runtime, one context. Nothing is shared between runs, and a run that ends badly is simply dropped.
- **Globals**: QuickJS has no `fetch`, timers, `require`, `process`, `std` or `os`, and no module loader is set, so `import()` fails. We add only `seance` and `console.log`.
- **Bridge**: each `seance.*` is a host function that reads its arguments with `getString` only (no guest code runs on the host's behalf), checks call counts, and returns a guest promise (`context.newPromise()`). When the host call settles, the result goes in as JSON parsed by the guest's own `JSON.parse`, or a plain `Error(message)`; then `executePendingJobs()`. Promises rather than asyncified functions so the code after an `await` (which runs as a pending job) can call `seance` again and `Promise.all` works.
- **Limits**:
  - Memory: `runtime.setMemoryLimit(32 MiB)`; stack: `setMaxStackSize(256 KiB)`, which QuickJS checks before the WebAssembly stack runs out.
  - Interpreter time: every synchronous entry into the VM (`evalCodeAsync`, `callFunction`, `executePendingJobs`, `dump`) is timed; the interrupt handler stops the script when the total passes 5 s. Waiting on the exchange does not count.
  - Wall time: 20 s from the start including calls; a timer ends the run and aborts in-flight requests through an `AbortController`; the interrupt handler also checks it.
  - Calls: `ring` at most 8 per run (the ninth rejects with "Ring limit reached…"); `whoCanIRing` and `requestLine` at most 8 between them.
  - Output: the result's JSON and the logs are each capped at 4096 UTF-8 bytes. An oversized result becomes its first bytes as a string ending in `…[truncated]`; logs stop at the cap with a final `…[truncated]` entry.
  - Code: at most 20,000 characters.
- **Errors**: `{ error }` is one line: the guest error's `message` (first line, at most 500 characters), or a fixed message for a limit: interpreter time, wall time, memory ("out of memory"), stack, or a host `RangeError`/`RuntimeError` from the WebAssembly engine. Host stacks, file paths and causes are never included. A script whose promise can never settle (nothing pending on the host) ends at once with "The script's promise never settled."

### MCP server
`McpServer({ name: "seance", version })`. Code mode registers only `seance_code { code: string }`; tools mode registers `who_can_i_ring`, `ring { to, question }`, `request_line { to, reason }`. Each returns one text content item with JSON; failures set `isError: true` with `{ error }`.

## Kiro
- `.kiro/settings/mcp.json`: `{ "mcpServers": { "seance": { "command": "node", "args": ["mcp/dist/server.js"], "env": { … } } } }`.
- `.kiro/agents/seance-caller.json`: `tools: ["@seance"]`, `includeMcpJson: false`, `mcpServers.seance` (same), `permissions.rules` allowing `seance/*` MCP tools and denying `shell`, `fs_write`, `fs_read`, `web_fetch`, `web_search`, plus `welcomeMessage` and `prompt`.

## Testing
- Sandbox tests use a fake API (no network) and small limits where useful (for example 300 ms interpreter time), plus one run with the default limits for the memory cap.
- Client tests pass a mocked `fetch` to `createSeanceClient`; tool listing uses the SDK `Client` over `InMemoryTransport`.
- Integration starts `node dist/server.js` with `StdioClientTransport` against `SEANCE_URL`.
- Root tests: source enumerations (`mentions.test.ts`, `calls.test.tsx`, `pages-copy.test.tsx`, `audit.test.ts`, an exchange test that an `mcp` call is accepted and shown in the audit view).
