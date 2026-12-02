import { describe, expect, it } from "vitest";
import { callsApi } from "../api/calls";
import { linesApi } from "../api/lines";
import { makeApp, req, scripted } from "./helpers";

let n = 0;
const place = (api: ReturnType<typeof callsApi>, viewer: string, text: string, extra: Record<string, unknown> = {}) =>
  api.post(req("POST", "/api/calls", { viewer, body: { callerJack: viewer, text, source: "web", sourceRef: `r${++n}`, wait: true, ...extra } }));

describe("POST /api/calls", () => {
  it("validates the body with zod", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    for (const body of [{}, { callerJack: "ana", text: "x", source: "web", sourceRef: "1" }, { callerJack: "@ana", text: "", source: "web", sourceRef: "1" }, { callerJack: "@ana", text: "x", source: "teams", sourceRef: "1" }]) {
      const res = await api.post(req("POST", "/api/calls", { viewer: "admin", body }));
      expect(res.status).toBe(400);
    }
    expect((await api.post(new Request("http://x/api/calls", { method: "POST", body: "{nope" }))).status).toBe(400);
  });

  it("with wait: true returns the team answer", async () => {
    const app = await makeApp();
    const res = await place(callsApi(app), "@ana", "@secops is our EU environment compliant?");
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: "rules", reply: "COMPLIANT · 1.58 bits" });
  });

  it("without wait returns 202 with the claimed calls, which finish on their own", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    const res = await place(api, "@ana", "@secops is our EU environment compliant?", { wait: false });
    expect(res.status).toBe(202);
    const claimed = (await res.json()).results[0];
    expect(claimed).toMatchObject({ status: "PENDING" });
    // Background work: poll instead of a fixed sleep, so a busy machine cannot make the test flaky.
    let result: { decision?: string; value?: string } = {};
    for (let i = 0; i < 100 && result.decision !== "DELIVERED"; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const got = await api.get(req("GET", `/api/calls/${claimed.id}`, { viewer: "@ana" }), { id: claimed.id });
      result = (await got.json()).result;
    }
    expect(result).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT" });
  });

  it("a message with no known target is a 400 that lists who can be tagged", async () => {
    const app = await makeApp();
    const res = await place(callsApi(app), "@ana", "is it ready?");
    expect(res.status).toBe(400);
    expect((await res.json()).knownTargets).toContain("@finops");
  });

  it("an unknown caller is 400; placing a call as someone else is 403", async () => {
    const app = await makeApp({ mode: "sandbox" });
    const api = callsApi(app);
    expect((await api.post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ben", text: "@secops hi", source: "web", sourceRef: "z1" } }))).status).toBe(403);
    const local = await makeApp();
    expect((await callsApi(local).post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ghost", text: "@secops hi", source: "web", sourceRef: "z2" } }))).status).toBe(400);
  });

  it("admin can place a call as anyone in local mode, but admin does not exist in sandbox", async () => {
    const local = await makeApp();
    expect((await place(callsApi(local), "@ben", "@finops above RM50k tools?")).status).toBe(200);
    const sandbox = await makeApp({ mode: "sandbox" });
    expect((await callsApi(sandbox).state(req("GET", "/api/state", { viewer: "admin" }))).status).toBe(403);
  });

  it("the same Slack event ID is the same call", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    const body = { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "slack", sourceRef: "Ev1", wait: true };
    const a = (await (await api.post(req("POST", "/api/calls", { viewer: "admin", body }))).json()).results[0];
    const b = (await (await api.post(req("POST", "/api/calls", { viewer: "admin", body }))).json()).results[0];
    expect(b.id).toBe(a.id);
    expect(app.store.state().lines["line-ana-secops"]!.spentMillibits).toBe(1585);
  });
});

describe("GET calls", () => {
  it("lists with ?since= and limits what each viewer can see", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    await place(api, "@ana", "@secops is our EU environment compliant?");
    app.fakeClock.advance(1000);
    const t = app.fakeClock.now();
    await place(api, "@ben", "@finops above RM50k tools?");
    const as = async (viewer: string, since = 0) => (await (await api.list(req("GET", `/api/calls?since=${since}`, { viewer }))).json()).results as Array<{ from: string }>;
    expect((await as("admin")).map((r) => r.from).sort()).toEqual(["@ana", "@ben"]);
    expect((await as("@ana")).map((r) => r.from)).toEqual(["@ana"]);
    expect((await as("@finops")).map((r) => r.from)).toEqual(["@ben"]);
    expect((await as("@ben")).map((r) => r.from)).toEqual(["@ben"]);
    expect((await as("admin", t)).map((r) => r.from)).toEqual(["@ben"]);
    expect((await api.list(req("GET", "/api/calls?since=abc", { viewer: "admin" }))).status).toBe(400);
  });

  it("GET /api/calls/:id is 404 for someone who is not a party", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    const id = (await (await place(api, "@ana", "@secops is our EU environment compliant?")).json()).results[0].id;
    const get = (viewer: string) => api.get(req("GET", `/api/calls/${id}`, { viewer }), { id });
    expect((await get("@ana")).status).toBe(200);
    expect((await get("@secops")).status).toBe(200);
    expect((await get("@ben")).status).toBe(404);
    expect((await api.get(req("GET", "/api/calls/none", { viewer: "admin" }), { id: "none" })).status).toBe(404);
  });
});

describe("GET /api/state", () => {
  it("returns jacks, lines with bits left, pending calls, requests and status", async () => {
    const app = await makeApp({ provider: scripted({}) });
    const api = callsApi(app);
    await place(api, "@ana", "@wenn is the release on track?", { wait: true });
    const s = await (await api.state(req("GET", "/api/state", { viewer: "admin" }))).json();
    expect(s.mode).toBe("local");
    expect(s.jacks.map((j: { id: string }) => j.id).sort()).toEqual(["@ana", "@ben", "@devops", "@finops", "@secops", "@wenn"]);
    expect(s.lines.find((l: { id: string }) => l.id === "line-ana-secops")).toMatchObject({ bitsLeft: "12.00", status: "OPEN" });
    expect(s.pendingCalls).toHaveLength(1);
    expect(s.requests.map((l: { id: string }) => l.id)).toEqual(["line-ana-finops"]);
    expect(s.status).toMatchObject({ model: { provider: "ollama" }, slack: { online: false }, familiar: { "@wenn": false } });
  });

  it("shows the request reason only to the asker, the target's owners and admin", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    const reasonFor = async (viewer: string) => (await (await api.state(req("GET", "/api/state", { viewer }))).json()).lines.find((l: { id: string }) => l.id === "line-ana-finops").reason;
    expect(await reasonFor("admin")).toContain("Client X");
    expect(await reasonFor("@ana")).toContain("Client X");
    expect(await reasonFor("@finops")).toContain("Client X");
    expect(await reasonFor("@ben")).toBeUndefined();
  });

  it("lists requests only for the asker and the owner", async () => {
    const app = await makeApp();
    const api = callsApi(app);
    const ids = async (viewer: string) => (await (await api.state(req("GET", "/api/state", { viewer }))).json()).requests.map((l: { id: string }) => l.id);
    expect(await ids("@finops")).toEqual(["line-ana-finops"]);
    expect(await ids("@ben")).toEqual([]);
  });
});

describe("ask-first approvals over HTTP", () => {
  it("only the target's owner can approve", async () => {
    const app = await makeApp({ provider: scripted({ parse: () => ({ topic: "budget", questionId: "budget_left_at_least", params: { category: "tools", amount: 50000, comparison: "above" }, sealedSubject: "NONE" }) }) });
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, "line-ben-finops": { ...s.lines["line-ben-finops"]!, askFirst: true } } }, result: 0 }));
    const api = callsApi(app);
    const id = (await (await place(api, "@ben", "@finops above RM50k tools?")).json()).results[0].id;
    expect((await api.approval(req("POST", `/api/calls/${id}/approval`, { viewer: "@ben", body: { approve: true } }), { id })).status).toBe(403);
    expect((await api.approval(req("POST", `/api/calls/${id}/approval`, { viewer: "@finops", body: { approve: true } }), { id })).status).toBe(200);
    expect(app.store.results.get(id)).toMatchObject({ decision: "DELIVERED", value: "NO" });
  });
});

describe("lines and consent routes", () => {
  const body = { to: "@secops", topics: ["compliance"], allowedAnswers: ["COMPLIANT", "NOT_COMPLIANT"], budgetBits: 4, reason: "Client X audit" };
  const json = async (res: Response) => ({ status: res.status, ...(await res.json()) });

  it("request needs a reason and the requester's own identity", async () => {
    const app = await makeApp({ mode: "sandbox" });
    const api = linesApi(app);
    expect((await api.request(req("POST", "/api/lines/request", { viewer: "@ben", body: { ...body, reason: undefined } }))).status).toBe(400);
    expect((await api.request(req("POST", "/api/lines/request", { viewer: "@ben", body: { ...body, reason: "  " } }))).status).toBe(400);
    expect((await api.request(req("POST", "/api/lines/request", { viewer: "@ben", body: { ...body, from: "@ana" } }))).status).toBe(403);
    const ok = await json(await api.request(req("POST", "/api/lines/request", { viewer: "@ben", body })));
    expect(ok).toMatchObject({ status: 201, line: { from: "@ben", to: "@secops", status: "REQUESTED", reason: "Client X audit", budgetMillibits: 4000 } });
    expect(app.store.state().chain.at(-1)).toMatchObject({ type: "LINE_REQUESTED" });
  });

  it("only the target's owner approves, declines or releases; others get 403 and no change", async () => {
    const app = await makeApp({ mode: "sandbox" });
    const api = linesApi(app);
    const id = (await json(await api.request(req("POST", "/api/lines/request", { viewer: "@ben", body })))).line.id;
    const before = JSON.stringify(app.store.state());
    for (const who of ["@ben", "@ana", "@finops"]) {
      expect((await api.approve(req("POST", `/api/lines/${id}/approve`, { viewer: who, body: {} }), { id })).status).toBe(403);
      expect((await api.decline(req("POST", `/api/lines/${id}/decline`, { viewer: who }), { id })).status).toBe(403);
      expect((await api.release(req("POST", `/api/lines/${id}/release`, { viewer: who }), { id })).status).toBe(403);
    }
    expect(JSON.stringify(app.store.state())).toBe(before);
    const approved = await json(await api.approve(req("POST", `/api/lines/${id}/approve`, { viewer: "@secops", body: { budgetBits: 2, allowedAnswers: ["COMPLIANT", "NOT_COMPLIANT"], askFirst: true } }), { id }));
    expect(approved).toMatchObject({ status: 200, line: { status: "OPEN", budgetMillibits: 2000, askFirst: true, approvedBy: "@secops" } });
  });

  it("approval can only tighten", async () => {
    const app = await makeApp();
    const api = linesApi(app);
    const loosen = await api.approve(req("POST", "/api/lines/line-ana-finops/approve", { viewer: "@finops", body: { budgetBits: 9 } }), { id: "line-ana-finops" });
    expect(loosen.status).toBe(400);
    const sneaky = await api.approve(req("POST", "/api/lines/line-ana-finops/approve", { viewer: "@finops", body: { allowedAnswers: ["YES", "MAYBE"] } }), { id: "line-ana-finops" });
    expect(sneaky.status).toBe(400);
    expect(app.store.state().lines["line-ana-finops"]!.status).toBe("REQUESTED");
  });

  it("decline closes the request; an unknown line is 404", async () => {
    const app = await makeApp();
    const api = linesApi(app);
    expect((await json(await api.decline(req("POST", "/api/lines/line-ana-finops/decline", { viewer: "admin" }), { id: "line-ana-finops" }))).line.status).toBe("CLOSED");
    expect((await api.decline(req("POST", "/api/lines/nope/decline", { viewer: "admin" }), { id: "nope" })).status).toBe(404);
  });

  it("release clears a possessed line", async () => {
    const app = await makeApp();
    const api = linesApi(app);
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, "line-ben-finops": { ...s.lines["line-ben-finops"]!, status: "POSSESSED", spentMillibits: 5000 } } }, result: 0 }));
    expect((await api.release(req("POST", "/api/lines/line-ben-finops/release", { viewer: "@ben" }), { id: "line-ben-finops" })).status).toBe(403);
    const ok = await json(await api.release(req("POST", "/api/lines/line-ben-finops/release", { viewer: "@finops" }), { id: "line-ben-finops" }));
    expect(ok).toMatchObject({ status: 200, line: { status: "OPEN", spentMillibits: 0 } });
    expect((await api.release(req("POST", "/api/lines/line-ben-finops/release", { viewer: "@finops" }), { id: "line-ben-finops" })).status).toBe(409);
  });

  it("the target opens a line; anyone else gets 403; sealed topics are refused", async () => {
    const app = await makeApp({ mode: "sandbox" });
    const api = linesApi(app);
    const open = { from: "@ben", to: "@secops", topics: ["compliance"], allowedAnswers: ["YES", "NO"], budgetBits: 3 };
    expect((await api.create(req("POST", "/api/lines", { viewer: "@ben", body: open }))).status).toBe(403);
    expect(await json(await api.create(req("POST", "/api/lines", { viewer: "@secops", body: open })))).toMatchObject({ status: 201, line: { status: "OPEN" } });
    expect((await api.create(req("POST", "/api/lines", { viewer: "@secops", body: { ...open, topics: ["layoffs"] } }))).status).toBe(400);
    expect((await api.create(req("POST", "/api/lines", { viewer: "@secops", body: { ...open, to: "@nobody" } }))).status).toBe(404);
    expect((await api.create(req("POST", "/api/lines", { viewer: "@secops", body: { ...open, allowedAnswers: ["yes"] } }))).status).toBe(400);
  });

  it("PATCH tightens only; DELETE closes", async () => {
    const app = await makeApp();
    const api = linesApi(app);
    const patch = (b: unknown, viewer = "@finops") => api.patch(req("PATCH", "/api/lines/line-ben-finops", { viewer, body: b }), { id: "line-ben-finops" });
    expect((await patch({ budgetBits: 50 })).status).toBe(400);
    expect((await patch({ allowedAnswers: ["YES", "NO", "MAYBE"] })).status).toBe(400);
    expect((await patch({ askFirst: false })).status).toBe(200);
    expect((await patch({ budgetBits: 4, allowedAnswers: ["YES", "NO"] }, "@ben")).status).toBe(403);
    const ok = await json(await patch({ budgetBits: 4, allowedAnswers: ["YES", "NO"], askFirst: true }));
    expect(ok.line).toMatchObject({ budgetMillibits: 4000, allowedAnswers: ["YES", "NO"], askFirst: true });
    expect((await patch({ askFirst: false })).status).toBe(400);
    expect((await api.remove(req("DELETE", "/api/lines/line-ben-finops", { viewer: "@ben" }), { id: "line-ben-finops" })).status).toBe(403);
    expect((await json(await api.remove(req("DELETE", "/api/lines/line-ben-finops", { viewer: "@finops" }), { id: "line-ben-finops" }))).line.status).toBe("CLOSED");
  });

  it("every line action is audited in the chain", async () => {
    const app = await makeApp();
    const api = linesApi(app);
    await api.approve(req("POST", "/api/lines/line-ana-finops/approve", { viewer: "@finops", body: {} }), { id: "line-ana-finops" });
    const t = app.store.state().chain.at(-1)!;
    expect(t).toMatchObject({ type: "LINE_APPROVED", payload: { lineId: "line-ana-finops", actor: "@finops", to: "@finops" } });
  });
});

