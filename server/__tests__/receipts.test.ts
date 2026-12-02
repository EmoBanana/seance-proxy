import { describe, expect, it } from "vitest";
import { adminApi } from "../api/admin";
import { call, demoModel, makeApp, req, type TestApp } from "./helpers";

async function story(app: TestApp) {
  await call(app, "@ben", "@finops is the tools budget above RM50k?");
  await call(app, "@ben", "@finops is Lamplight Analytics an approved vendor?");
  await call(app, "@ana", "@secops is our EU environment compliant?");
  await call(app, "@ana", "@devops what should we quote for 500 users in the EU at 99.9% uptime?");
}
const audit = async (app: TestApp, viewer: string) => (await (await adminApi(app).audit(req("GET", "/api/audit", { viewer }))).json()) as { tickets: Array<Record<string, any>>; verified: boolean };

describe("receipts stay with the owner", () => {
  for (const [label, provider] of [["rules", null], ["a model", demoModel()]] as const) {
    it(`as Ana (${label}) there is no evidence in /api/audit`, async () => {
      const app = await makeApp({ provider });
      await story(app);
      const r = await audit(app, "@ana");
      expect(r.tickets.length).toBeGreaterThan(4);
      for (const t of r.tickets) expect(t).not.toHaveProperty("evidence");
      expect(JSON.stringify(r)).not.toMatch(/q4-budget|approved-vendors|regions\.md|unit-costs|sha256|locator/);
    });

    it(`as Ben, the caller (${label}), there is no evidence either`, async () => {
      const app = await makeApp({ provider });
      await story(app);
      for (const t of (await audit(app, "@ben")).tickets) expect(t).not.toHaveProperty("evidence");
    });
  }

  it("as FinOps it has file, locator and hash for its own tickets only", async () => {
    const app = await makeApp();
    await story(app);
    const r = await audit(app, "@finops");
    const withEvidence = r.tickets.filter((t) => t.evidence);
    expect(withEvidence.map((t) => t.evidence[0].file)).toEqual(["q4-budget.csv", "approved-vendors.md"]);
    expect(withEvidence[0]!.evidence).toEqual([{ file: "q4-budget.csv", locator: "category=tools", sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }]);
    expect(withEvidence[1]!.evidence[0]).toMatchObject({ file: "approved-vendors.md", locator: "Vendor=Lamplight Analytics" });
    expect(r.tickets.filter((t) => t.evidence)).toHaveLength(2); // the SecOps and DevOps receipts are not FinOps' to see
  });

  it("admin sees every receipt; SecOps sees the documents it was asked about", async () => {
    const app = await makeApp();
    await story(app);
    expect((await audit(app, "admin")).tickets.filter((t) => t.evidence)).toHaveLength(4);
    const sec = (await audit(app, "@secops")).tickets.filter((t) => t.evidence);
    expect(sec).toHaveLength(1);
    expect(sec[0]!.evidence[0]).toMatchObject({ file: "regions.md", locator: "EU environment" });
  });

  it("never row contents, heading text excepted: no cell values from the vault files", async () => {
    const app = await makeApp({ provider: demoModel() });
    await story(app);
    const text = JSON.stringify(await audit(app, "admin"));
    for (const secret of ["37400", "82600", "120000", "2027-03", "Pending security review", "Rejected (data residency)", "2026-11-20", "Encryption at rest", "2600", "11.20", "0.35"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("the stored ticket carries the evidence inside the hashed payload", async () => {
    const app = await makeApp();
    await story(app);
    const t = app.store.state().chain.find((x) => x.type === "DELIVERED")!;
    expect((t.payload as { evidence: unknown[] }).evidence).toEqual(t.evidence);
  });

  it("the audit chain verifies", async () => {
    const app = await makeApp();
    await story(app);
    expect((await audit(app, "@ana")).verified).toBe(true);
  });
});
