import { describe, expect, it } from "vitest";
import { createExchangeClient, NoTarget, SwitchboardDown, UnknownCaller } from "../exchange-client";
import { delivered, fakeFetch, lineView } from "./helpers";

const client = (reply: Parameters<typeof fakeFetch>[0]) => {
  const f = fakeFetch(reply);
  return { c: createExchangeClient({ url: "http://exchange.test/", fetch: f.fetch }), requests: f.requests };
};

describe("exchange client", () => {
  it("places a call with the documented body and the admin viewer header", async () => {
    const { c, requests } = client(() => ({ status: 200, body: { results: [delivered()] } }));
    const r = await c.placeCall({ callerJack: "@ana", text: "@secops is the EU region compliant?", sourceRef: "Ev123" });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: "POST",
      path: "/api/calls",
      headers: { "x-seance-viewer": "admin" },
      body: { callerJack: "@ana", text: "@secops is the EU region compliant?", source: "slack", sourceRef: "Ev123", wait: true },
    });
    expect(r.pending).toBe(false);
    expect(r.results[0]).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT" });
  });

  it("returns pending results from a 202", async () => {
    const pending = { ...delivered(), decision: "CONNECT", status: "PENDING" };
    const { c } = client(() => ({ status: 202, body: { results: [pending], pending: true } }));
    const r = await c.placeCall({ callerJack: "@ana", text: "@wenn on track?", sourceRef: "Ev1" });
    expect(r.pending).toBe(true);
    expect(r.results[0]?.status).toBe("PENDING");
  });

  it("keeps only the fields the bot reads", async () => {
    const { c } = client(() => ({ status: 200, body: { results: [{ ...delivered(), text: "the question", evidence: [{ file: "budget.csv" }], juror: { reason: "x" } }] } }));
    const r = await c.placeCall({ callerJack: "@ana", text: "t", sourceRef: "e" });
    expect(Object.keys(r.results[0]!)).not.toContain("text");
    expect(Object.keys(r.results[0]!)).not.toContain("evidence");
    expect(Object.keys(r.results[0]!)).not.toContain("juror");
  });

  it("turns a network error into SwitchboardDown", async () => {
    const { c } = client(() => new TypeError("fetch failed"));
    await expect(c.placeCall({ callerJack: "@ana", text: "t", sourceRef: "e" })).rejects.toMatchObject({ name: "SwitchboardDown", code: "NETWORK" });
  });

  it("turns a 500 and an unreadable body into SwitchboardDown", async () => {
    const a = client(() => ({ status: 500, body: { error: "INTERNAL" } }));
    await expect(a.c.getCall("x")).rejects.toBeInstanceOf(SwitchboardDown);
    const b = client(() => ({ status: 200, body: { nope: true } }));
    await expect(b.c.getCall("x")).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("types UNKNOWN_CALLER and NO_TARGET", async () => {
    const a = client(() => ({ status: 400, body: { error: "UNKNOWN_CALLER" } }));
    await expect(a.c.placeCall({ callerJack: "@zed", text: "t", sourceRef: "e" })).rejects.toBeInstanceOf(UnknownCaller);
    const b = client(() => ({ status: 400, body: { error: "NO_TARGET" } }));
    await expect(b.c.placeCall({ callerJack: "@ana", text: "t", sourceRef: "e" })).rejects.toBeInstanceOf(NoTarget);
  });

  it("reads one call, the settings and the lines, and posts the heartbeat", async () => {
    const { c, requests } = client((req) => {
      if (req.path === "/api/calls/call%201") return { status: 200, body: { result: delivered() } };
      if (req.path === "/api/settings") return { status: 200, body: { slackUsers: { U1: "@ana" }, vaults: [] } };
      if (req.path === "/api/lines") return { status: 200, body: { lines: [lineView()] } };
      return { status: 200, body: { ok: true } };
    });
    expect((await c.getCall("call 1")).decision).toBe("DELIVERED");
    expect(await c.getSettings()).toEqual({ slackUsers: { U1: "@ana" } });
    expect((await c.getLines())[0]).toMatchObject({ id: "line-ana-secops", budgetBits: "12.00" });
    await c.heartbeat();
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      "GET /api/calls/call%201",
      "GET /api/settings",
      "GET /api/lines",
      "POST /api/integrations/slack/heartbeat",
    ]);
    expect(requests.every((r) => r.headers["x-seance-viewer"] === "admin")).toBe(true);
  });

  it("never requests the audit endpoint", async () => {
    const { c, requests } = client(() => ({ status: 200, body: { results: [delivered()], result: delivered(), lines: [], slackUsers: {} } }));
    await c.placeCall({ callerJack: "@ana", text: "t", sourceRef: "e" });
    await c.getCall("c");
    await c.getSettings();
    await c.getLines();
    await c.heartbeat();
    expect(requests.some((r) => r.path.includes("/api/audit"))).toBe(false);
  });
});
