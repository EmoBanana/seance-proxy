import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { call, demoModel, makeApp, REPO_ROOT } from "./helpers";

const Q500 = "@devops what should we quote for 500 users in the EU at 99.9% uptime?";
const Q2000 = "@devops what should we quote for 2,000 users in the EU at 99.9% uptime?";

describe("quote (DevOps, priced in code)", () => {
  it("the sample numbers: cost RM8,200 and needed RM11,070 for 500 users", () => {
    const row = readFileSync(path.join(REPO_ROOT, "vaults/devops/unit-costs.csv"), "utf8").split("\n").find((l) => l.startsWith("EU,99.9,"))!.split(",");
    const [base, perUser, margin] = [Number(row[2]), Number(row[3]), Number(row[4])];
    const cost = base + perUser * 500;
    expect(Math.round(cost)).toBe(8200);
    expect(Math.round(cost * (1 + margin))).toBe(11070);
    expect(Math.round((base + perUser * 2000) * (1 + margin))).toBeGreaterThan(25000);
  });

  for (const [label, provider] of [["the rules agent", null], ["a model parser", demoModel()]] as const) {
    describe(`with ${label}`, () => {
      it("500 users -> QUOTE_RM12K, answered by code", async () => {
        const app = await makeApp({ provider });
        const [r] = await call(app, "@ana", Q500);
        expect(r).toMatchObject({ decision: "DELIVERED", value: "QUOTE_RM12K", agent: "code", bits: "2.32" });
        expect(r!.parser).toBe(provider ? "fake-model" : "rules");
      });

      it("2,000 users -> CUSTOM_QUOTE", async () => {
        const app = await makeApp({ provider });
        const [r] = await call(app, "@ana", Q2000);
        expect(r).toMatchObject({ decision: "DELIVERED", value: "CUSTOM_QUOTE", agent: "code" });
      });

      it("the cost, margin, unit prices and needed never appear in a prompt, a result or a ticket", async () => {
        const app = await makeApp({ provider });
        const results = [...(await call(app, "@ana", Q500)), ...(await call(app, "@ana", Q2000))];
        const seen = JSON.stringify([results, app.store.state().chain, app.store.results.since(0), app.store.answers.all()]);
        for (const secret of ["2600", "11.20", "11.2", "0.35", "8200", "11070", "33750", "25000"]) expect(seen).not.toContain(secret);
        if (provider) for (const secret of ["2600", "11.20", "0.35", "8200"]) expect(provider.allText).not.toContain(secret);
      });

      it("only unit-costs.csv is read; the cloud invoice is never opened", async () => {
        const app = await makeApp({ provider });
        await call(app, "@ana", Q500);
        await call(app, "@ana", Q2000);
        expect(app.spy.opened()).not.toContain("cloud-invoice-2026-11.csv");
        expect(new Set(app.spy.reads())).toEqual(new Set(["unit-costs.csv"]));
      });
    });
  }

  it("the ticket keeps the file, locator and hash for the owner, never the row", async () => {
    const app = await makeApp();
    await call(app, "@ana", Q500);
    const t = app.store.state().chain.at(-1)!;
    expect(t.evidence).toEqual([{ file: "unit-costs.csv", locator: "region=EU,sla=99.9", sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    expect(t.payload).toMatchObject({ agent: "code" });
  });

  it("a quote missing its parts says what to include and costs nothing", async () => {
    const app = await makeApp();
    const [r] = await call(app, "@ana", "@devops what should we quote for 500 users in the EU?");
    expect(r).toMatchObject({ decision: "NOT_ANSWERABLE", missing: ["uptime"], reply: "Include the uptime in your question." });
    expect(app.store.state().lines["line-ana-devops"]!.spentMillibits).toBe(0);
    expect(app.spy.reads()).toEqual([]);
  });

  it("asking the same quote again is a repeat: free, and no file is read again", async () => {
    const app = await makeApp();
    await call(app, "@ana", Q500);
    app.spy.clear();
    const [again] = await call(app, "@ana", Q500);
    expect(again).toMatchObject({ decision: "REPEAT", value: "QUOTE_RM12K", bits: "0.00" });
    expect(app.spy.reads()).toEqual([]);
  });
});
