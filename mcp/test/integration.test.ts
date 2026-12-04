// Against a running exchange: SEANCE_URL=http://localhost:3000 npm test -- integration
// Starts the built server (npm run build) through the MCP SDK client over stdio, as Kiro or any MCP client would.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXAMPLE } from "../src/api.js";

const SEANCE_URL = process.env.SEANCE_URL;
const SERVER = fileURLToPath(new URL("../dist/server.js", import.meta.url));

describe.skipIf(!SEANCE_URL)("integration: seance_code against a running exchange", () => {
  let client: Client;

  beforeAll(async () => {
    if (!existsSync(SERVER)) throw new Error("Build the server first: npm --prefix mcp run build");
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [SERVER],
      env: { SEANCE_URL: SEANCE_URL!, SEANCE_CALLER: "@ana", SEANCE_MCP_MODE: "code", PATH: process.env.PATH ?? "" },
      stderr: "ignore",
    });
    client = new Client({ name: "seance-integration", version: "1.0.0" });
    await client.connect(transport);
  });

  afterAll(async () => {
    await client?.close();
  });

  it("lists exactly the seance_code tool", async () => {
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["seance_code"]);
  });

  it("rings @secops and @devops in one script: COMPLIANT and QUOTE_RM12K, so GO", async () => {
    const r = await client.callTool({ name: "seance_code", arguments: { code: EXAMPLE } });
    const out = JSON.parse((r.content as Array<{ text: string }>)[0]!.text);
    expect(r.isError).toBeFalsy();
    expect(out).toEqual({ result: { verdict: "GO", quote: "QUOTE_RM12K" }, logs: [] });

    // The answers stayed in the sandbox; this script returns what each ring saw, to check COMPLIANT itself.
    const seen = await client.callTool({
      name: "seance_code",
      arguments: { code: `async () => { const eu = await seance.ring("@secops", "is our EU environment compliant?"); return { stamp: eu.stamp, answer: eu.answer, keys: Object.keys(eu).sort() }; }` },
    });
    const s = JSON.parse((seen.content as Array<{ text: string }>)[0]!.text);
    expect(s.result.answer).toBe("COMPLIANT");
    expect(["DELIVERED", "REPEAT", "ALREADY_KNOWN"]).toContain(s.result.stamp);
    expect(s.result.keys.every((k: string) => ["stamp", "answer", "bitsLeft", "route"].includes(k))).toBe(true);
  });

  it("whoCanIRing sees Ana's open lines to @secops and @devops", async () => {
    const r = await client.callTool({
      name: "seance_code",
      arguments: { code: `async () => (await seance.whoCanIRing()).filter((l) => l.status === "OPEN").map((l) => l.agent).sort()` },
    });
    const out = JSON.parse((r.content as Array<{ text: string }>)[0]!.text);
    expect(out.result).toEqual(expect.arrayContaining(["@devops", "@secops"]));
  });

  it("the sandbox still refuses host access over the real transport", async () => {
    const r = await client.callTool({ name: "seance_code", arguments: { code: `async () => globalThis.constructor.constructor("return process")().env` } });
    expect(r.isError).toBe(true);
    expect(JSON.parse((r.content as Array<{ text: string }>)[0]!.text)).toEqual({ error: "'process' is not defined" });
  });
});
