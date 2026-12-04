import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyChain } from "../../core/audit";
import { adminApi } from "../api/admin";
import { callsApi } from "../api/calls";
import { copyVault, makeApp, req } from "./helpers";

const DEMO = "admin-token-123";
const body = async (res: Response) => ({ status: res.status, ...(await res.json()) });

describe("viewer defaults", () => {
  it("admin in local mode, @ana in sandbox", async () => {
    const local = await makeApp();
    expect((await body(await callsApi(local).state(req("GET", "/api/state")))).viewer).toBe("admin");
    const sandbox = await makeApp({ mode: "sandbox" });
    expect((await body(await callsApi(sandbox).state(req("GET", "/api/state")))).viewer).toBe("@ana");
  });
  it("rejects a malformed viewer", async () => {
    const app = await makeApp();
    expect((await callsApi(app).state(req("GET", "/api/state", { viewer: "ana; drop" }))).status).toBe(400);
  });
});

describe("audit", () => {
  it("returns tickets through ticketForViewer with verified", async () => {
    const app = await makeApp();
    await callsApi(app).post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "a1", wait: true } }));
    const r = await body(await adminApi(app).audit(req("GET", "/api/audit", { viewer: "@secops" })));
    expect(r.verified).toBe(true);
    expect(r.tickets.at(-1)).toMatchObject({ decision: "DELIVERED", value: "COMPLIANT", bits: "1.58", agent: "rules" });
    expect(r.tickets.at(-1).evidence[0]).toMatchObject({ file: "regions.md" });
    expect((await body(await adminApi(app).audit(req("GET", "/api/audit?limit=0", { viewer: "admin" })))).status).toBe(400);
  });
  it("accepts calls from MCP and shows each ticket's source", async () => {
    const app = await makeApp();
    const placed = await body(await callsApi(app).post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "mcp", sourceRef: "mcp:1", wait: true } })));
    expect(placed.results[0]).toMatchObject({ source: "mcp", decision: "DELIVERED", value: "COMPLIANT" });
    await callsApi(app).post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@secops is it fine?", source: "web", sourceRef: "w1", wait: true } }));
    const r = await body(await adminApi(app).audit(req("GET", "/api/audit", { viewer: "@ana" })));
    const sources = r.tickets.filter((t: { source?: string }) => t.source).map((t: { source: string }) => t.source);
    expect(sources).toContain("mcp");
    expect(sources).toContain("web");
    expect(r.tickets.find((t: { decision: string }) => t.decision === "LINE_OPENED")?.source).toBeUndefined();
    expect((await callsApi(app).post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@secops hi", source: "teams", sourceRef: "t1" } }))).status).toBe(400);
  });
  it("verified turns false when a ticket is changed", async () => {
    const app = await makeApp();
    await callsApi(app).post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "a2", wait: true } }));
    const chain = app.store.state().chain;
    expect(verifyChain(chain)).toBe(true);
    await app.store.update((s) => ({ state: { ...s, chain: s.chain.map((t, i) => (i === 0 ? { ...t, payload: { ...(t.payload as object), tampered: true } } : t)) }, result: 0 }));
    expect((await body(await adminApi(app).audit(req("GET", "/api/audit", { viewer: "admin" })))).verified).toBe(false);
  });
});

describe("secrets", () => {
  it("owners and admin see their secrets; others see none", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const keys = async (viewer: string) => (await body(await api.secrets(req("GET", "/api/secrets", { viewer })))).secrets.map((s: { key: string }) => s.key);
    expect(await keys("@finops")).toHaveLength(4);
    expect(await keys("admin")).toHaveLength(4);
    expect(await keys("@ana")).toEqual([]);
    expect(await keys("@secops")).toEqual([]);
    const tools = (await body(await api.secrets(req("GET", "/api/secrets", { viewer: "@finops" })))).secrets.find((s: { key: string }) => s.key.includes("tools"));
    expect(tools).toMatchObject({ label: "Tools budget left (Q4)", declared: { lo: 0, hi: 120000 }, floor: 20000, anyoneCouldKnow: { lo: 0, hi: 120000 }, revealedBits: "0.00", maxBits: "2.58" });
  });

  it("reseal is for the secret's owner only", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const key = "finops.q4.tools.remaining_rm";
    const before = JSON.stringify(app.store.state());
    expect((await api.reseal(req("POST", `/api/secrets/${key}/reseal`, { viewer: "@ana" }), { key })).status).toBe(403);
    expect((await api.reseal(req("POST", `/api/secrets/${key}/reseal`, { viewer: "@secops" }), { key })).status).toBe(403);
    expect(JSON.stringify(app.store.state())).toBe(before);
    expect((await api.reseal(req("POST", "/api/secrets/nope/reseal", { viewer: "@finops" }), { key: "nope" })).status).toBe(404);
    const ok = await body(await api.reseal(req("POST", `/api/secrets/${key}/reseal`, { viewer: "@finops" }), { key }));
    expect(ok).toMatchObject({ status: 200, decision: "RESEALED" });
    expect(app.store.state().chain.at(-1)).toMatchObject({ type: "RESEALED" });
  });
});

describe("settings", () => {
  it("reports vault status, including 'No vault policy' and policy errors", async () => {
    const noPolicy = mkdtempSync(path.join(os.tmpdir(), "np-"));
    writeFileSync(path.join(noPolicy, "notes.md"), "# hi");
    const broken = copyVault("devops");
    writeFileSync(path.join(broken, "vault-policy.json"), '{"owner":"@devops"}');
    const app = await makeApp({ folders: { "@secops": noPolicy, "@devops": broken } });
    const s = await body(await adminApi(app).settingsGet(req("GET", "/api/settings")));
    const by = Object.fromEntries(s.vaults.map((v: { jack: string }) => [v.jack, v]));
    expect(by["@secops"]).toMatchObject({ state: "none", label: "No vault policy" });
    expect(by["@devops"]).toMatchObject({ state: "error" });
    expect(by["@devops"].error).toContain("modelReads");
    expect(by["@finops"]).toMatchObject({ state: "ok", folder: "vaults/finops" });
  });

  it("a broken policy disables the vault: it answers nothing", async () => {
    const broken = copyVault("devops");
    writeFileSync(path.join(broken, "vault-policy.json"), "not json");
    const app = await makeApp({ folders: { "@devops": broken } });
    const r = await body(await callsApi(app).post(req("POST", "/api/calls", { viewer: "@ana", body: { callerJack: "@ana", text: "@devops quote for 500 users in the EU at 99.9%", source: "web", sourceRef: "b1", wait: true } })));
    expect(r.results[0]).toMatchObject({ decision: "NOT_ANSWERABLE" });
    expect(app.spy.reads()).toEqual([]);
  });

  it("PUT accepts the access-request link, sealed terms and a vault folder in local mode", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const folder = copyVault("secops");
    const put = (b: unknown, viewer = "admin") => api.settingsPut(req("PUT", "/api/settings", { viewer, body: b }));
    const ok = await body(await put({ accessRequestUrl: "https://example.com/r?o={owner}&q={question}", sealed: { everyone: ["layoff", "pregnancy"], byJack: { "@secops": ["breach"] } }, vaultFolders: { "@secops": folder } }));
    expect(ok).toMatchObject({ status: 200, accessRequestUrl: "https://example.com/r?o={owner}&q={question}", sealed: { everyone: ["layoff", "pregnancy"] } });
    expect(ok.vaults.find((v: { jack: string }) => v.jack === "@secops").folder).toBe(folder);
    expect(app.store.state().sealed.everyone).toEqual(["layoff", "pregnancy"]);
    expect(app.store.state().chain.at(-1)).toMatchObject({ type: "SETTINGS_CHANGED" });
    expect((await body(await put({ accessRequestUrl: null }))).accessRequestUrl).toBeNull();
  });

  it("PUT validates: bad URL, missing folder, sealed term already on a line, wrong person", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const put = (b: unknown, viewer = "admin") => api.settingsPut(req("PUT", "/api/settings", { viewer, body: b }));
    expect((await put({ accessRequestUrl: "javascript:alert(1)" })).status).toBe(400);
    expect((await put({ vaultFolders: { "@finops": "/definitely/not/here" } })).status).toBe(400);
    expect((await put({ vaultFolders: { "@ana": "/tmp" } })).status).toBe(404);
    expect((await put({ sealed: { everyone: ["budget"], byJack: {} } })).status).toBe(409);
    expect((await put({ accessRequestUrl: "https://example.com" }, "@finops")).status).toBe(403);
    expect((await put({ vaultFolders: { "@finops": "vaults/finops" } }, "@secops")).status).toBe(403);
    expect((await put({ vaultFolders: { "@finops": "vaults/finops" } }, "@finops")).status).toBe(200);
  });

  it("sandbox refuses every edit, including the sealed terms", async () => {
    const app = await makeApp({ mode: "sandbox" });
    const api = adminApi(app);
    const before = JSON.stringify(app.store.state().sealed);
    for (const b of [{ sealed: { everyone: [], byJack: {} } }, { accessRequestUrl: "https://example.com" }, { vaultFolders: { "@finops": "/tmp" } }]) {
      expect((await api.settingsPut(req("PUT", "/api/settings", { viewer: "@finops", body: b }))).status).toBe(403);
    }
    expect(JSON.stringify(app.store.state().sealed)).toBe(before);
    const view = await body(await api.settingsGet(req("GET", "/api/settings")));
    expect(view).toMatchObject({ mode: "sandbox", editable: false, sealed: { editable: false } });
  });

  it("an edited vault folder changes where answers come from (the secrets follow the policy)", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const folder = copyVault("finops");
    const policy = JSON.parse(await (await import("node:fs/promises")).readFile(path.join(folder, "vault-policy.json"), "utf8"));
    policy.secrets = policy.secrets.slice(0, 1);
    policy.questions = policy.questions.filter((q: { id: string }) => q.id === "vendor_approved");
    writeFileSync(path.join(folder, "vault-policy.json"), JSON.stringify(policy));
    await api.settingsPut(req("PUT", "/api/settings", { viewer: "admin", body: { vaultFolders: { "@finops": folder } } }));
    expect(Object.keys(app.store.state().secrets)).toEqual(["finops.q4.tools.remaining_rm"]);
  });
});

describe("health and heartbeat", () => {
  it("health tells which model answered last and never includes the key", async () => {
    const app = await makeApp({ mode: "sandbox", env: { GEMINI_API_KEY: "sk-test-key-123456" } });
    const h = await body(await adminApi(app).health(req("GET", "/api/health")));
    expect(h).toMatchObject({ ok: true, mode: "sandbox", provider: "rules", lastModel: null });
    expect(JSON.stringify(h)).not.toContain("sk-test-key");
  });
  it("slack heartbeat is local and admin only", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    expect((await api.slackHeartbeat(req("POST", "/api/integrations/slack/heartbeat", { viewer: "@ana" }))).status).toBe(403);
    expect((await api.slackHeartbeat(req("POST", "/api/integrations/slack/heartbeat", { viewer: "admin" }))).status).toBe(200);
    const s = await body(await callsApi(app).state(req("GET", "/api/state", { viewer: "admin" })));
    expect(s.status.slack.online).toBe(true);
    app.fakeClock.advance(3 * 60 * 1000);
    expect((await body(await callsApi(app).state(req("GET", "/api/state", { viewer: "admin" })))).status.slack.online).toBe(false);
    const sandbox = await makeApp({ mode: "sandbox" });
    expect((await adminApi(sandbox).slackHeartbeat(req("POST", "/api/integrations/slack/heartbeat", { viewer: "@ana" }))).status).toBe(403);
  });
});

describe("demo routes", () => {
  it("without or with a wrong token: 401 and nothing changes", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    await callsApi(app).post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "d1", wait: true } }));
    const before = JSON.stringify([app.store.state(), app.store.meta.get("clockOffset")]);
    for (const token of [undefined, "wrong-token-0000", ""]) {
      expect((await api.demoReset(req("POST", "/api/demo/reset", { token }))).status).toBe(401);
      expect((await api.demoAdvance(req("POST", "/api/demo/advance-clock", { token, body: { days: 7 } }))).status).toBe(401);
    }
    expect(JSON.stringify([app.store.state(), app.store.meta.get("clockOffset")])).toBe(before);
  });

  it("are disabled when DEMO_ADMIN_TOKEN is not configured", async () => {
    const app = await makeApp({ env: { DEMO_ADMIN_TOKEN: "" } });
    expect((await adminApi(app).demoReset(req("POST", "/api/demo/reset", { token: "anything-goes" }))).status).toBe(404);
  });

  it("reset reseeds and advance-clock moves time forward and refills lines", async () => {
    const app = await makeApp();
    const api = adminApi(app);
    const calls = callsApi(app);
    await calls.post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ana", text: "@secops is our EU environment compliant?", source: "web", sourceRef: "d2", wait: true } }));
    expect(app.store.state().lines["line-ana-secops"]!.spentMillibits).toBe(1585);
    const t0 = app.clock.now();
    const adv = await body(await api.demoAdvance(req("POST", "/api/demo/advance-clock", { token: DEMO, body: { days: 7 } })));
    expect(adv.now - t0).toBe(7 * 86_400_000);
    await calls.post(req("POST", "/api/calls", { viewer: "admin", body: { callerJack: "@ana", text: "@secops is APAC compliant?", source: "web", sourceRef: "d3", wait: true } }));
    expect(app.store.state().lines["line-ana-secops"]!.spentMillibits).toBe(1585);
    expect((await api.demoAdvance(req("POST", "/api/demo/advance-clock", { token: DEMO, body: { days: 999 } }))).status).toBe(400);
    expect((await api.demoReset(req("POST", "/api/demo/reset", { token: DEMO }))).status).toBe(200);
    expect(app.store.state().chain).toEqual([]);
    expect(app.store.meta.get("clockOffset")).toBeUndefined();
    expect(app.store.state().lines["line-ana-finops"]!.status).toBe("REQUESTED");
  });
});
