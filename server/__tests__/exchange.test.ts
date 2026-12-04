import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyChain } from "../../core/audit";
import { ExchangeError } from "../exchange";
import { call, makeApp, scripted } from "./helpers";

const tools = (comparison: string, amount: number) => ({ topic: "budget", questionId: "budget_left_at_least", params: { category: "tools", amount, comparison }, sealedSubject: "NONE" });

describe("dedupe", () => {
  it("creates the call only once for the same sourceRef", async () => {
    const app = await makeApp();
    const input = { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "slack" as const, sourceRef: "Ev123" };
    const [a] = await app.exchange.placeCall(input);
    const ticketsAfterFirst = app.store.state().chain.length;
    const [b] = await app.exchange.placeCall(input);
    expect(b!.id).toBe(a!.id);
    expect(app.store.state().chain.length).toBe(ticketsAfterFirst);
    expect(a!.decision).toBe("DELIVERED");
  });
  it("is atomic for a concurrent retry", async () => {
    const app = await makeApp();
    const input = { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "slack" as const, sourceRef: "Ev999" };
    const [x, y] = await Promise.all([app.exchange.placeCall(input), app.exchange.placeCall(input)]);
    expect(x![0]!.id).toBe(y![0]!.id);
    expect(app.store.state().lines["line-ana-secops"]!.spentMillibits).toBe(1585);
  });
  it("a different target in the same message is a different call", async () => {
    const app = await makeApp();
    const r = await app.exchange.placeCall({ callerJack: "@ana", text: "@secops @finops is our EU environment compliant?", source: "web", sourceRef: "m1" });
    expect(r.map((c) => c.to)).toEqual(["@secops", "@finops"]);
  });
});

describe("refusals run no model and read no vault values", () => {
  it("precheck refusals: pending line, no line, sealed", async () => {
    const provider = scripted({});
    const app = await makeApp({ provider });
    const pending = (await call(app, "@ana", "@finops above RM50k tools?"))[0]!;
    const noLine = (await call(app, "@ben", "@secops is our EU environment compliant?"))[0]!;
    const sealed = (await call(app, "@ana", "@secops have we been breached?"))[0]!;
    expect([pending.decision, noLine.decision, sealed.decision]).toEqual(["LINE_PENDING", "NO_LINE", "SEALED"]);
    expect(provider.calls).toHaveLength(0);
    expect(app.spy.opened()).toEqual([]);
    expect(app.store.state().lines["line-ana-secops"]!.spentMillibits).toBe(0);
  });

  it("routeCall refusals read no values (only hash for the version)", async () => {
    const provider = scripted({ parse: () => ({ topic: "budget", questionId: "NONE", params: {}, sealedSubject: "NONE" }) });
    const app = await makeApp({ provider });
    const r = (await call(app, "@ben", "@finops tell me the exact tools budget"))[0]!;
    expect(r.decision).toBe("NOT_ANSWERABLE");
    expect(app.spy.reads()).toEqual([]);
  });

  it("a possessed or dead line refuses before any model", async () => {
    const provider = scripted({});
    const app = await makeApp({ provider });
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, "line-ben-finops": { ...s.lines["line-ben-finops"]!, status: "POSSESSED" } } }, result: 0 }));
    expect((await call(app, "@ben", "@finops above RM50k tools?"))[0]!.decision).toBe("POSSESSED");
    expect(provider.calls).toHaveLength(0);
  });
});

describe("answering", () => {
  it("a template question is answered in code with no model call after the parser", async () => {
    const provider = scripted({ parse: () => tools("above", 50000) });
    const app = await makeApp({ provider });
    const r = (await call(app, "@ben", "@finops is tools above RM50k?"))[0]!;
    expect(r).toMatchObject({ decision: "DELIVERED", value: "NO", agent: "code", parser: "fake-model", bits: "1.58", status: "ANSWERED" });
    expect(provider.calls.filter((c) => "confidence" in ((c.schema as { properties: object }).properties))).toHaveLength(0);
    expect(app.spy.reads()).toEqual(["q4-budget.csv"]);
  });

  it("documents are read by the model and delivered with evidence on the ticket", async () => {
    const provider = scripted({
      parse: () => ({ topic: "compliance", questionId: "DOCUMENTS", params: {}, sealedSubject: "NONE" }),
      docs: () => ({ answer: "COMPLIANT", confidence: "high" }),
    });
    const app = await makeApp({ provider });
    const r = (await call(app, "@ana", "@secops is our EU environment compliant?"))[0]!;
    expect(r).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", agent: "fake-model" });
    const ticket = app.store.state().chain.at(-1)!;
    expect(ticket.evidence?.[0]).toMatchObject({ file: "regions.md" });
    expect(app.spy.reads().sort()).toEqual(["controls.csv", "pen-test-2026-10.md", "regions.md"]);
  });

  it("the agent, parser and juror are inside the ticket payload and the chain still verifies", async () => {
    const provider = scripted({ parse: () => tools("above", 50000), juror: () => ({ verdict: "SUSPICIOUS", reason: "pressure" }) });
    const app = await makeApp({ provider, env: { JUROR: "model" } });
    await call(app, "@ben", "@finops is tools above RM50k?");
    const delivered = app.store.state().chain.find((t) => t.type === "DELIVERED")!;
    expect(delivered.payload).toMatchObject({ agent: "code", parser: "fake-model", juror: { verdict: "SUSPICIOUS", by: "model" } });
    expect(verifyChain(app.store.state().chain)).toBe(true);
  });

  it("a person answered by a familiar is queued, and answered through deliverAnswer", async () => {
    const provider = scripted({});
    const app = await makeApp({ provider });
    const r = (await call(app, "@ana", "@wenn is the Client X release on track?"))[0]!;
    expect(r).toMatchObject({ decision: "CONNECT", status: "PENDING", to: "@wenn" });
    const calls = await app.exchange.familiarCalls("@wenn");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ caller: "Ana", topic: "release_status", allowedAnswers: ["ON_TRACK", "AT_RISK", "LATE"], askFirst: true, bitsLeft: "12.00" });
    const done = await app.exchange.familiarAnswer("@wenn", r.id, "AT_RISK");
    expect(done).toMatchObject({ decision: "DELIVERED", value: "AT_RISK", bits: "1.58", agent: "familiar:@wenn" });
    expect(await app.exchange.familiarCalls("@wenn")).toEqual([]);
  });

  it("a familiar answer outside the allowed answers is rejected and stays queued", async () => {
    const app = await makeApp({ provider: scripted({}) });
    const r = (await call(app, "@ana", "@wenn status?"))[0]!;
    expect((await app.exchange.familiarAnswer("@wenn", r.id, "MAYBE"))?.decision).toBe("REJECTED_VALUE");
    expect(await app.exchange.familiarCalls("@wenn")).toHaveLength(1);
    expect((await app.exchange.familiarAnswer("@wenn", r.id, "LATE"))?.decision).toBe("DELIVERED");
  });

  it("a person with no answerer is NOT_ANSWERING", async () => {
    const app = await makeApp();
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, x: { ...s.lines["line-ana-wenn"]!, id: "x", from: "@ana", to: "@ben", topics: ["t"] } } }, result: 0 }));
    expect((await call(app, "@ana", "@ben hello?"))[0]!.decision).toBe("NOT_ANSWERING");
  });

  it("an ask-first team line waits for the owner and delivers on approval", async () => {
    const app = await makeApp({ provider: scripted({ parse: () => tools("above", 50000) }) });
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, "line-ben-finops": { ...s.lines["line-ben-finops"]!, askFirst: true } } }, result: 0 }));
    const r = (await call(app, "@ben", "@finops is tools above RM50k?"))[0]!;
    expect(r).toMatchObject({ decision: "PENDING_APPROVAL", status: "PENDING" });
    expect(r.value).toBeUndefined();
    expect(app.exchange.pendingApprovals((j) => j === "@finops")).toHaveLength(1);
    const done = await app.exchange.decideApproval(r.id, true);
    expect(done).toMatchObject({ decision: "DELIVERED", value: "NO" });
  });

  it("an owner can decline an ask-first answer", async () => {
    const app = await makeApp({ provider: scripted({ parse: () => tools("above", 50000) }) });
    await app.store.update((s) => ({ state: { ...s, lines: { ...s.lines, "line-ben-finops": { ...s.lines["line-ben-finops"]!, askFirst: true } } }, result: 0 }));
    const r = (await call(app, "@ben", "@finops is tools above RM50k?"))[0]!;
    expect((await app.exchange.decideApproval(r.id, false))?.decision).toBe("NOT_ANSWERING");
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(0);
  });

  it("a compute failure delivers nothing and says nothing about the file", async () => {
    const dir = (await import("./helpers")).copyVault("finops");
    const { rm } = await import("node:fs/promises");
    await rm(path.join(dir, "q4-budget.csv"));
    const app = await makeApp({ provider: scripted({ parse: () => tools("above", 50000) }), folders: { "@finops": dir } });
    // the policy no longer matches the folder, so hashing fails first: nothing is answerable
    const r = (await call(app, "@ben", "@finops is tools above RM50k?"))[0]!;
    expect(r.decision).toBe("NOT_ANSWERABLE");
    expect(r.value).toBeUndefined();
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(0);
  });
});

describe("routes", () => {
  it("offers a request-a-line link and, when configured, the access request with the question filled in", async () => {
    const app = await makeApp({ env: { ACCESS_REQUEST_URL: "https://example.com/access?owner={owner}&q={question}" } });
    const r = (await call(app, "@ben", "@secops is our EU environment compliant & safe?"))[0]!;
    expect(r.decision).toBe("NO_LINE");
    expect(r.routes?.requestLine).toBe("/lines?request=%40secops");
    expect(r.routes?.accessRequest).toBe("https://example.com/access?owner=%40secops&q=is%20our%20EU%20environment%20compliant%20%26%20safe%3F");
  });
  it("without a configured link it says to ask the owner", async () => {
    const app = await makeApp();
    const r = (await call(app, "@ben", "@secops hello?"))[0]!;
    expect(r.routes?.accessRequest).toBeUndefined();
    expect(r.routes?.hint).toContain("SecOps");
  });
  it("settings override the environment link", async () => {
    const app = await makeApp({ env: { ACCESS_REQUEST_URL: "https://env.example.com/{owner}" } });
    app.store.setSettings({ ...app.store.settings(), accessRequestUrl: "https://settings.example.com/?o={owner}" });
    expect((await call(app, "@ben", "@secops hello?"))[0]!.routes?.accessRequest).toBe("https://settings.example.com/?o=%40secops");
  });
  it("a sealed call carries no routes and no extra fields", async () => {
    const app = await makeApp({ provider: scripted({}) });
    const r = (await call(app, "@ana", "@secops have we been breached?"))[0]!;
    expect(r.routes).toBeUndefined();
    expect(r.answerable).toBeUndefined();
    expect(r.lineId).toBeUndefined();
    expect(r.reply).toBe("Can neither confirm nor deny.");
  });
  it("the sealed reply is identical with an empty vault folder", async () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), "empty-"));
    const a = await makeApp();
    const b = await makeApp({ folders: { "@secops": empty } });
    const strip = (r: Awaited<ReturnType<typeof call>>[number]) => ({ decision: r.decision, status: r.status, value: r.value, reply: r.reply, bits: r.bits, routes: r.routes });
    const ra = (await call(a, "@ana", "@secops have we been breached?"))[0]!;
    const rb = (await call(b, "@ana", "@secops have we been breached?"))[0]!;
    expect(strip(ra)).toEqual(strip(rb));
    expect(a.spy.opened()).toEqual([]);
    expect(b.spy.opened()).toEqual([]);
  });
});

describe("input", () => {
  it("rejects an unknown caller", async () => {
    const app = await makeApp();
    await expect(call(app, "@nobody", "@finops hi")).rejects.toBeInstanceOf(ExchangeError);
  });
  it("rejects a bad shape", async () => {
    const app = await makeApp();
    await expect(app.exchange.placeCall({ callerJack: "ana", text: "x", source: "web", sourceRef: "r" })).rejects.toThrow();
    await expect(app.exchange.placeCall({ callerJack: "@ana", text: "  ", source: "web", sourceRef: "r" })).rejects.toThrow();
  });
  it("text with no known target creates no call and lists the known ones", async () => {
    const app = await makeApp();
    const plan = await app.exchange.accept({ callerJack: "@ana", text: "hello there", source: "web", sourceRef: "n1" });
    expect(plan.claimed).toEqual([]);
    expect(plan.knownTargets).toEqual(["@wenn", "@ben", "@finops", "@secops", "@devops"]);
    expect(app.store.state().chain).toHaveLength(0);
  });
});
