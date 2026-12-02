import { describe, expect, it } from "vitest";
import { familiarApi } from "../api/familiar";
import { call, makeApp, type TestApp } from "./helpers";

const WENN = "wenn-token-123";
const BEN = "ben-token-4567";

const get = (path: string, token?: string) => new Request(`http://x${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const post = (path: string, body: unknown, token?: string) =>
  new Request(`http://x${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

async function setup(): Promise<{ app: TestApp; api: ReturnType<typeof familiarApi>; callId: string }> {
  const app = await makeApp({ env: { FAMILIAR_TOKEN_BEN: BEN } });
  const [r] = await call(app, "@ana", "@wenn is the Client X release on track?");
  return { app, api: familiarApi(app), callId: r!.id };
}
const snapshot = (app: TestApp) => JSON.stringify([app.store.state(), app.store.queue.all(), app.store.results.since(0)]);

describe("familiar API", () => {
  it("returns the queued calls with caller, topic, question, allowed answers, askFirst and bits left", async () => {
    const { api, callId } = await setup();
    const res = await api.calls(get("/api/familiar/calls?jack=@wenn", WENN));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.calls).toEqual([
      expect.objectContaining({ callId, caller: "Ana", topic: "release_status", question: "is the Client X release on track?", allowedAnswers: ["ON_TRACK", "AT_RISK", "LATE"], askFirst: true, bitsLeft: "12.00" }),
    ]);
  });

  it("answers through deliverAnswer", async () => {
    const { app, api, callId } = await setup();
    const res = await api.answer(post("/api/familiar/answer", { callId, value: "AT_RISK" }, WENN));
    expect(res.status).toBe(200);
    expect((await res.json()).result).toMatchObject({ decision: "DELIVERED", value: "AT_RISK", bits: "1.58" });
    expect(app.store.state().chain.at(-1)).toMatchObject({ type: "DELIVERED" });
    expect(app.store.state().lines["line-ana-wenn"]!.spentMillibits).toBe(1585);
  });

  it("a value outside the allowed answers is not delivered (400 for bad shape, REJECTED_VALUE otherwise)", async () => {
    const { app, api, callId } = await setup();
    expect((await api.answer(post("/api/familiar/answer", { callId, value: "not valid" }, WENN))).status).toBe(400);
    const res = await api.answer(post("/api/familiar/answer", { callId, value: "MAYBE" }, WENN));
    expect((await res.json()).result.decision).toBe("REJECTED_VALUE");
    expect(app.store.state().lines["line-ana-wenn"]!.spentMillibits).toBe(0);
  });

  it("an unknown call is 404", async () => {
    const { api } = await setup();
    expect((await api.answer(post("/api/familiar/answer", { callId: "nope", value: "LATE" }, WENN))).status).toBe(404);
  });

  it("pull-plugs closes every line into that jack", async () => {
    const { app, api } = await setup();
    const res = await api.pullPlugs(post("/api/familiar/pull-plugs", {}, WENN));
    expect((await res.json()).closed).toEqual(["line-ana-wenn"]);
    expect(app.store.state().lines["line-ana-wenn"]!.status).toBe("CLOSED");
    expect(app.store.state().lines["line-ana-secops"]!.status).toBe("OPEN");
    expect((await call(app, "@ana", "@wenn again?"))[0]!.decision).toBe("CLOSED");
  });

  it("heartbeat marks the familiar online", async () => {
    const { app, api } = await setup();
    expect(app.exchange.heartbeatAt("familiar", "@wenn")).toBeUndefined();
    expect((await api.heartbeat(post("/api/familiar/heartbeat", {}, WENN))).status).toBe(200);
    expect(app.exchange.heartbeatAt("familiar", "@wenn")).toBe(app.fakeClock.now());
  });
});

describe("tokens: 401 and nothing changes", () => {
  const cases: Array<[string, (api: ReturnType<typeof familiarApi>, callId: string, token?: string) => Promise<Response>]> = [
    ["calls", (api, _id, t) => api.calls(get("/api/familiar/calls?jack=@wenn", t))],
    ["answer", (api, id, t) => api.answer(post("/api/familiar/answer", { callId: id, value: "LATE" }, t))],
    ["pull-plugs", (api, _id, t) => api.pullPlugs(post("/api/familiar/pull-plugs", {}, t))],
    ["heartbeat", (api, _id, t) => api.heartbeat(post("/api/familiar/heartbeat", {}, t))],
  ];
  for (const [name, run] of cases) {
    for (const [label, token] of [["missing", undefined], ["wrong", "wrong-token-000"], ["empty", ""]] as const) {
      it(`${name} with a ${label} token`, async () => {
        const { app, api, callId } = await setup();
        const before = snapshot(app);
        const res = await run(api, callId, token);
        expect(res.status).toBe(401);
        expect(snapshot(app)).toBe(before);
        expect(app.exchange.heartbeatAt("familiar", "@wenn")).toBeUndefined();
      });
    }
  }

  it("a token for another jack cannot read, answer or close @wenn's lines", async () => {
    const { app, api, callId } = await setup();
    const before = snapshot(app);
    expect((await api.calls(get("/api/familiar/calls?jack=@wenn", BEN))).status).toBe(401);
    expect((await api.answer(post("/api/familiar/answer", { callId, value: "LATE" }, BEN))).status).toBe(404);
    expect(snapshot(app)).toBe(before);
    expect((await api.pullPlugs(post("/api/familiar/pull-plugs", {}, BEN))).status).toBe(200);
    expect(app.store.state().lines["line-ana-wenn"]!.status).toBe("OPEN");
  });

  it("a request with no tokens configured is 401", async () => {
    const app = await makeApp({ env: { FAMILIAR_TOKEN_WENN: "" } });
    expect((await familiarApi(app).heartbeat(post("/api/familiar/heartbeat", {}, "anything-at-all"))).status).toBe(401);
  });
});
