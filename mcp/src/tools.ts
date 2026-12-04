import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { LIMITS, codeToolDescription, paramDoc, toolDescription, type Limits } from "./api.js";
import { SeanceError, type SeanceClient } from "./client.js";
import type { Mode } from "./config.js";
import { runCode, type SandboxApi } from "./sandbox.js";

export const VERSION = "0.1.0";
export const CODE_TOOLS = ["seance_code"] as const;
export const PLAIN_TOOLS = ["who_can_i_ring", "ring", "request_line"] as const;

const text = (value: unknown, isError = false): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }], ...(isError ? { isError: true } : {}) });
/** A failure as `{ error }`: a SeanceError's message, or a fixed line. Never a host stack or cause. */
const failure = (e: unknown): CallToolResult => text({ error: e instanceof SeanceError ? e.message : "The call failed." }, true);

/** The sandbox's three functions, bridged to the one shared client. */
export const sandboxApi = (client: SeanceClient): SandboxApi => ({
  whoCanIRing: (signal) => client.whoCanIRing(signal),
  ring: (to, question, signal) => client.ring(to as string, question as string, signal),
  requestLine: (to, reason, signal) => client.requestLine(to as string, reason as string, signal),
});

export interface ServerOptions {
  mode: Mode;
  client: SeanceClient;
  /** Tests shorten the sandbox limits. */
  limits?: Partial<Limits>;
}

export function createSeanceServer({ mode, client, limits }: ServerOptions): McpServer {
  const server = new McpServer({ name: "seance", version: VERSION });

  if (mode === "code") {
    server.registerTool(
      "seance_code",
      {
        title: "Ring agents with a script",
        description: codeToolDescription(),
        inputSchema: { code: z.string().min(1).max(LIMITS.maxCodeChars).describe("An async arrow function, `async () => { ... }`, that uses `seance`. Its return value is all you get back.") },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      },
      async ({ code }) => {
        const out = await runCode(code, sandboxApi(client), limits);
        return text(out, "error" in out);
      },
    );
    return server;
  }

  server.registerTool(
    "who_can_i_ring",
    { title: "Who can I ring?", description: toolDescription("who_can_i_ring"), annotations: { readOnlyHint: true, openWorldHint: true } },
    async () => {
      try {
        return text(await client.whoCanIRing());
      } catch (e) {
        return failure(e);
      }
    },
  );
  server.registerTool(
    "ring",
    {
      title: "Ring an agent",
      description: toolDescription("ring"),
      inputSchema: { to: z.string().describe(paramDoc("ring", "to")), question: z.string().describe(paramDoc("ring", "question")) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ to, question }) => {
      try {
        return text(await client.ring(to, question));
      } catch (e) {
        return failure(e);
      }
    },
  );
  server.registerTool(
    "request_line",
    {
      title: "Request a line",
      description: toolDescription("request_line"),
      inputSchema: { to: z.string().describe(paramDoc("request_line", "to")), reason: z.string().describe(paramDoc("request_line", "reason")) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ to, reason }) => {
      try {
        return text(await client.requestLine(to, reason));
      } catch (e) {
        return failure(e);
      }
    },
  );
  return server;
}
