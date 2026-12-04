# seance-mcp: any agent can ring

An [MCP](https://modelcontextprotocol.io) server for the Séance Proxy switchboard. It lets an AI agent (Kiro, or any other MCP client) place calls on the exchange the way a person does from Slack or the web: every ring is a real call that spends bits, honours floors and sealed subjects, and is sealed in the Ledger. The Ledger and The Line show these calls as **via MCP**.

## Why Code Mode

Code Mode is the default. Instead of one tool per action, the server exposes a single tool, `seance_code`. The agent writes a short async JavaScript function against a typed `seance` API, and the server runs it in a WebAssembly sandbox (QuickJS). This follows Cloudflare's [Code Mode](https://blog.cloudflare.com/code-mode/) and Anthropic's [code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp).

It suits this product. A script can ring `@secops` and `@devops`, combine the two answers and return only `GO` or `NO-GO`. The individual answers stay in the sandbox, and only the return value reaches the model. That is "answers, not access" applied to the caller's own agent.

## Install and build

Node 22 or later. From the repo root:

```sh
npm --prefix mcp ci
npm --prefix mcp run build      # compiles to mcp/dist/
```

Other scripts: `npm --prefix mcp run typecheck`, `npm --prefix mcp test`, `npm --prefix mcp start` (runs `node dist/server.js`).

The server speaks MCP over **stdio**. It reads three environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `SEANCE_URL` | `https://seance-proxy.vercel.app` | The exchange to call |
| `SEANCE_CALLER` | `@ana` | Who places the calls (sent as `x-seance-viewer`) |
| `SEANCE_MCP_MODE` | `code` | `code` (one `seance_code` tool) or `tools` (plain tools) |

The server keeps one client for the life of the process, with a small in-memory cookie jar, so the hosted sandbox's `seance_room` cookie is kept between calls.

## Use it in Kiro

1. Start the app (`npm run dev`, or a sandbox build) so the exchange answers on `http://localhost:3000`.
2. Build the server as above.
3. Open the repo in Kiro and trust the folder when Kiro asks. Kiro doesn't load an untrusted folder's MCP config.
4. The workspace config `.kiro/settings/mcp.json` already registers `seance` (`node mcp/dist/server.js` with `SEANCE_URL=http://localhost:3000`, `SEANCE_CALLER=@ana`, `SEANCE_MCP_MODE=code`). The MCP servers tab in the Kiro panel should list `seance` as connected, with one tool, `seance_code`. If the list stays empty after you trust the folder, restart Kiro IDE.
5. For a locked-down caller, switch to the custom agent **`seance-caller`** (`.kiro/agents/seance-caller.json`): in the CLI, `/agent swap seance-caller` or `kiro-cli chat --agent seance-caller`; in the IDE, pick it from the agent selector in the chat input bar (it shows **Default** until you switch). The Default agent asks you to approve each `seance_code` call (`autoApprove` is empty in `mcp.json`), while `seance-caller` is pre-allowed for the `seance` tools only. It has only the `seance` tools (`tools: ["@seance"]`, `includeMcpJson: false`, its own `mcpServers.seance` entry), no built-in read, write, shell or web tools, and a prompt that tells it to learn things only by ringing, to prefer one `seance_code` script that returns only the verdict, and never to ask agents for raw figures.
6. Ask it something, then open The Line in the app with **Viewing as** set to Ana. Her calls from Kiro show slips stamped **VIA MCP**.

To point Kiro at the hosted exchange, change `SEANCE_URL` in both files to `https://seance-proxy.vercel.app` (or remove it: that is the default).

## Use it from any other MCP client

Any client that can launch a stdio server works. The usual config shape:

```json
{
  "mcpServers": {
    "seance": {
      "command": "node",
      "args": ["/absolute/path/to/seance-proxy/mcp/dist/server.js"],
      "env": { "SEANCE_URL": "https://seance-proxy.vercel.app", "SEANCE_CALLER": "@ana", "SEANCE_MCP_MODE": "code" }
    }
  }
}
```

From code, with the MCP SDK:

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "my-agent", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: "node", args: ["mcp/dist/server.js"], env: { SEANCE_URL: "http://localhost:3000", PATH: process.env.PATH! } }));
const r = await client.callTool({ name: "seance_code", arguments: { code: "async () => (await seance.whoCanIRing()).map((l) => l.agent)" } });
```

## The two modes

**Code Mode** (`SEANCE_MCP_MODE=code`, the default) registers exactly one tool, `seance_code { code }`. Its description carries TypeScript declarations for the API, generated from `src/api.ts`, with doc comments:

```ts
declare const seance: {
  whoCanIRing(): Promise<Agent[]>;                       // { agent, status, replies, bitsLeft, questions: [{ topic, says }] }
  ring(to: string, question: string): Promise<Ring>;      // { stamp, answer, bitsLeft, route? }
  requestLine(to: string, reason: string): Promise<LineRequest>; // { status }
};
declare const console: { log(...args: unknown[]): void };
```

The tool returns JSON: `{ result, logs }`, or `{ error }` (with `isError`).

**Tools mode** (`SEANCE_MCP_MODE=tools`) registers three plain tools with the same behaviour:

- `who_can_i_ring`: `GET /api/lines`, keeps the caller's lines, and for each agent `GET /api/agents/:jack/questions`.
- `ring { to, question }`: `POST /api/calls` with `source: "mcp"`, a fresh `sourceRef: "mcp:<uuid>"` and `wait: true`. It returns only `{ stamp, answer, bitsLeft, route? }`: the decision, the allowed value or `null`, the bits left, and on refusals that offer one, the access-request link or the page to request a line. Nothing else from the call result leaves the client.
- `request_line { to, reason }`: `POST /api/lines/request` for a yes/no line at 4 bits a week on the agent's own topics (or `general`). The owner decides and can only tighten it. Returns `{ status }`, for example `REQUESTED` or `LINE_EXISTS`.

A question cannot tag anyone (`@name` or a Slack `<@U…>`): `to` names the agent, so one ring is always exactly one call.

## Sandbox limits and security model

The sandbox can reach the exchange through the three `seance` functions and nothing else.

- **Isolation.** Every `seance_code` call gets a fresh worker thread, a fresh WebAssembly instance of QuickJS (the asyncify release build, `@jitl/quickjs-wasmfile-release-asyncify`), one runtime and one context. Nothing is shared between runs. The worker gets an empty environment, and its stdout and stderr are drained and dropped, so nothing in the sandbox can write to the MCP protocol's stdout.
- **Globals.** Only `seance` and a `console` whose `log` is captured. QuickJS has no `fetch`, timers, `require`, `process`, `Buffer`, `std`, `os` or module loader, so `import()` fails, and `globalThis.constructor.constructor("return process")()` just throws `'process' is not defined` inside the sandbox.
- **Bridge.** The host reads `seance.*` arguments as strings only, so no guest code runs on the host's behalf. Results go back as JSON, parsed by the guest. Host errors reach the script as a plain message ("The call failed.", or the exchange's own refusal), never with a stack or cause.
- **Limits per run:**
  - 32 MB of memory (`setMemoryLimit`), and a 256 KB interpreter stack so deep recursion fails cleanly.
  - 5 s of interpreter time. QuickJS's interrupt handler stops the script, and waiting on the exchange does not count. A watchdog in the parent also terminates the worker 250 ms past the budget, in case a long native operation never reaches an interrupt check.
  - 20 s of wall time, including calls. The parent terminates the worker and aborts in-flight requests.
  - At most **8 `ring` calls**; the ninth is refused with "Ring limit reached…" and never reaches the exchange (counted in the sandbox and again in the parent). `whoCanIRing` and `requestLine` share a separate cap of 8.
  - The return value's JSON and the logs are each capped at 4 KB. Longer output is cut and ends in `…[truncated]`.
  - `code` can be at most 20,000 characters.
- **Errors.** `{ error }` is one line: the script's own error message, or a fixed message for a limit, such as "Stopped: the script used more than 5 s of interpreter time." Host stack traces and paths are never included.
- **The exchange still decides.** The sandbox only limits what a script can do. Every ring is checked by the exchange like any other call: the line must be open, only allowed answers cross, bits are spent, floors and sealed subjects hold, and the call is sealed in the Ledger.
- **Client.** Requests go only to `SEANCE_URL` with `redirect: "error"`, so the caller header and cookies never follow a redirect elsewhere. Each request has a 30 s timeout. Replies are checked with zod, and only the fields above are passed on.

`test/sandbox.test.ts` covers the escapes (`fetch`, `require`, `process`, the `Function`-constructor trick, timers, `import()`), the interrupted infinite loop, the slow-built-in watchdog, the memory cap, deep recursion, the ninth ring, the wall-time limit, output truncation and errors without host stacks.

## Example: GO or NO-GO

```js
async () => {
  const eu = await seance.ring("@secops", "is our EU environment compliant?");
  const quote = await seance.ring("@devops", "what should we quote for 500 users in the EU at 99.9% uptime?");
  return { verdict: eu.answer === "COMPLIANT" ? "GO" : "NO-GO", quote: quote.answer };
}
```

On the sample data this returns:

```json
{ "result": { "verdict": "GO", "quote": "QUOTE_RM12K" }, "logs": [] }
```

The model sees the verdict and the quote band, never DevOps' infra cost, margin or vendor discounts, and not even SecOps' raw reply.

## Tests

```sh
npm --prefix mcp test                                                      # sandbox, client, both modes (no network)
SEANCE_URL=http://localhost:3000 npm --prefix mcp test -- integration      # after npm --prefix mcp run build, against a running exchange
```

The integration test starts `dist/server.js` through the MCP SDK client over stdio, runs the example and expects `COMPLIANT` and `QUOTE_RM12K`.
