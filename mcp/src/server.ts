#!/usr/bin/env node
// Séance Proxy MCP server over stdio. stdout carries the protocol only; anything for people goes to stderr.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSeanceClient } from "./client.js";
import { loadConfig } from "./config.js";
import { createSeanceServer } from "./tools.js";

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (e) {
    process.stderr.write(`seance-mcp: ${e instanceof Error ? e.message : "bad configuration"}\n`);
    process.exit(2);
  }
  const client = createSeanceClient({ url: config.url, caller: config.caller });
  const server = createSeanceServer({ mode: config.mode, client });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`seance-mcp: ${config.mode} mode, ringing ${config.url} as ${config.caller}\n`);
}

main().catch(() => {
  process.stderr.write("seance-mcp: could not start\n");
  process.exit(1);
});
