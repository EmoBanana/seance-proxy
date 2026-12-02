import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendTicket } from "../../core/audit";
import { openLine } from "../../core/lines";
import { loadConfig } from "../env";
import { createStore, MemoryBackend, type Store } from "../store";
import { fakeClock } from "./helpers";

const root = path.resolve(__dirname, "../..");
const open: Store[] = [];
afterEach(() => {
  for (const s of open.splice(0)) s.close();
});

async function make(env: Record<string, string>, backend?: MemoryBackend): Promise<Store> {
  const store = await createStore({ config: loadConfig(env, root), clock: fakeClock(), backend });
  open.push(store);
  return store;
}

describe("seed", () => {
  it("builds jacks, lines, secrets and sealed subjects from data/ and the vault policies", async () => {
    const store = await make({ MODE: "sandbox" });
    const s = store.state();
    expect(Object.keys(s.jacks).sort()).toEqual(["@ana", "@ben", "@devops", "@finops", "@secops", "@wenn"]);
    expect(Object.keys(s.lines)).toHaveLength(5);
    expect(Object.keys(s.secrets).sort()).toEqual([
      "finops.q4.hardware.remaining_rm",
      "finops.q4.tools.remaining_rm",
      "finops.q4.training.remaining_rm",
      "finops.q4.travel.remaining_rm",
    ]);
    expect(s.sealed.everyone).toContain("layoff");
    expect(s.sealed.byJack["@secops"]).toContain("breach");
    expect(s.chain).toEqual([]);
  });

  it("converts budgetBits to millibits and defaults a missing status to OPEN with approvedBy", async () => {
    const s = (await make({ MODE: "sandbox" })).state();
    const line = s.lines["line-ana-secops"]!;
    expect(line.budgetMillibits).toBe(12000);
    expect(line.status).toBe("OPEN");
    expect(line.approvedBy).toBe("@secops");
    expect(s.lines["line-ben-finops"]!.budgetMillibits).toBe(10000);
    expect(s.lines["line-ana-devops"]!.budgetMillibits).toBe(24000);
  });

  it("keeps REQUESTED lines requested", async () => {
    const line = (await make({ MODE: "sandbox" })).state().lines["line-ana-finops"]!;
    expect(line.status).toBe("REQUESTED");
    expect(line.budgetMillibits).toBe(4000);
    expect(line.requestedBy).toBe("@ana");
    expect(line.reason).toContain("Client X");
  });

  it("reset reseeds", async () => {
    const store = await make({ MODE: "sandbox" });
    await store.update((s) => ({ state: { ...s, chain: appendTicket(s.chain, "X", {}, 1) }, result: 0 }));
    expect(store.state().chain).toHaveLength(1);
    await store.reset();
    expect(store.state().chain).toHaveLength(0);
    expect(store.state().lines["line-ana-finops"]!.status).toBe("REQUESTED");
  });

  it("sandbox mode creates no database file", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "nodb-"));
    const config = loadConfig({ MODE: "sandbox", DB_PATH: path.join(dir, "x.db") }, root);
    const store = await createStore({ config, clock: fakeClock() });
    open.push(store);
    expect(store.kind).toBe("memory");
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("adapters", () => {
  it("local mode uses sqlite at DB_PATH", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "db-"));
    const file = path.join(dir, "seance.db");
    const store = await make({ MODE: "local", DB_PATH: file });
    expect(store.kind).toBe("sqlite");
    expect(existsSync(file)).toBe(true);
  });

  async function scenario(store: Store) {
    await store.update((s) => {
      const r = openLine(
        s,
        { id: "l-new", from: "@ben", to: "@secops", topics: ["compliance"], allowedAnswers: ["YES", "NO"], budgetMillibits: 3000 },
        "@secops",
        1000,
      );
      if (!r.ok) throw new Error(r.reason);
      return { state: { ...r.state, chain: appendTicket(r.state.chain, "LINE_OPENED", { lineId: "l-new" }, 1000) }, result: 0 };
    });
    await store.update((s) => {
      const { ["line-ben-finops"]: _gone, ...lines } = s.lines;
      return { state: { ...s, lines, knowledge: { k: { key: "k", lo: 1, hi: 9, version: "v" } } }, result: 0 };
    });
    store.results.put({
      id: "r1", ref: "web:m1:@finops", source: "web", from: "@ben", to: "@finops", text: "q", decision: "DELIVERED", status: "ANSWERED",
      chargedMillibits: 1000, bits: "1", createdAt: 5, updatedAt: 5,
    });
    store.answers.put("r1", { agent: "code" });
    store.queue.put({ callId: "r1", jack: "@wenn", kind: "familiar", queuedAt: 5 });
    store.meta.set("clockOffset", 123);
    store.setSettings({ vaultFolders: { "@finops": "x" }, slackUsers: {}, accessRequestUrl: "https://example.com/?q={question}" });
  }

  function snapshot(store: Store) {
    return {
      state: store.state(),
      people: store.people(),
      settings: store.settings(),
      result: store.results.byRef("web:m1:@finops"),
      since: store.results.since(0).map((r) => r.id),
      answer: store.answers.get("r1"),
      queue: store.queue.all(),
      offset: store.meta.get<number>("clockOffset"),
    };
  }

  it("memory and sqlite return the same results for the same operations", async () => {
    const mem = await make({ MODE: "sandbox" });
    const dir = mkdtempSync(path.join(os.tmpdir(), "db-"));
    const sql = await make({ MODE: "local", DB_PATH: path.join(dir, "a.db") });
    await scenario(mem);
    await scenario(sql);
    expect(snapshot(sql)).toEqual(snapshot(mem));
  });

  it("sqlite survives a restart", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "db-"));
    const env = { MODE: "local", DB_PATH: path.join(dir, "b.db") };
    const first = await make(env);
    await scenario(first);
    const before = snapshot(first);
    first.close();
    open.pop();
    const second = await make(env);
    expect(snapshot(second)).toEqual(before);
  });

  it("rewriting the newest ticket persists", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "db-"));
    const env = { MODE: "local", DB_PATH: path.join(dir, "c.db") };
    const first = await make(env);
    await first.update((s) => ({ state: { ...s, chain: appendTicket(s.chain, "A", { n: 1 }, 1) }, result: 0 }));
    await first.update((s) => ({ state: { ...s, chain: appendTicket(s.chain.slice(0, -1), "A", { n: 1, agent: "code" }, 1) }, result: 0 }));
    const expected = first.state().chain;
    first.close();
    open.pop();
    expect((await make(env)).state().chain).toEqual(expected);
  });
});
