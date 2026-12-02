import { describe, expect, it } from "vitest";
import { linesApi } from "../api/lines";
import { call, makeApp, req, type TestApp } from "./helpers";

async function fourBitVendorLine(app: TestApp) {
  const res = await linesApi(app).patch(req("PATCH", "/api/lines/line-ben-finops", { viewer: "@finops", body: { budgetBits: 4 } }), { id: "line-ben-finops" });
  expect(res.status).toBe(200);
  expect((await res.json()).line).toMatchObject({ budgetMillibits: 4000, allowedAnswers: ["YES", "NO", "NEEDS_REVIEW"] });
}
const vendor = (name: string) => `@finops is ${name} an approved vendor?`;

describe("budget: a hard limit", () => {
  it("4 bits answer two different vendor questions (3.17 bits); the third is DEAD_LINE", async () => {
    const app = await makeApp();
    await fourBitVendorLine(app);

    const [a] = await call(app, "@ben", vendor("Lamplight Analytics"));
    const [b] = await call(app, "@ben", vendor("Bakelite Cloud"));
    expect(a).toMatchObject({ decision: "DELIVERED", value: "YES", bits: "1.58", bitsLeft: "2.41" });
    expect(b).toMatchObject({ decision: "DELIVERED", value: "YES", bits: "1.58", bitsLeft: "0.83" });
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(3170);

    const [c] = await call(app, "@ben", vendor("Ninth Gate Software"));
    expect(c).toMatchObject({ decision: "DEAD_LINE", status: "REFUSED", bits: "0.00" });
    expect(c!.value).toBeUndefined();
    expect(c!.reply).toContain("out of bits");
    const line = app.store.state().lines["line-ben-finops"]!;
    expect(line.status).toBe("DEAD");
    expect(line.spentMillibits).toBe(3170);
  });

  it("a dead line refuses everything before any model or file, even a repeat", async () => {
    const app = await makeApp();
    await fourBitVendorLine(app);
    for (const v of ["Lamplight Analytics", "Bakelite Cloud", "Ninth Gate Software"]) await call(app, "@ben", vendor(v));
    app.spy.clear();
    for (const q of [vendor("Lamplight Analytics"), vendor("Hollow Oak Training"), "@finops is the tools budget above RM50k?"]) {
      expect((await call(app, "@ben", q))[0]).toMatchObject({ decision: "DEAD_LINE" });
    }
    expect(app.spy.opened()).toEqual([]);
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(3170);
  });

  it("the line comes back next week with a fresh budget", async () => {
    const app = await makeApp();
    await fourBitVendorLine(app);
    for (const v of ["Lamplight Analytics", "Bakelite Cloud", "Ninth Gate Software"]) await call(app, "@ben", vendor(v));
    app.fakeClock.advance(7 * 86_400_000);
    expect((await call(app, "@ben", vendor("Ninth Gate Software")))[0]).toMatchObject({ decision: "DELIVERED", value: "NO", bits: "1.58" });
    expect(app.store.state().lines["line-ben-finops"]).toMatchObject({ status: "OPEN", spentMillibits: 1585 });
  });

  it("an unknown vendor is NEEDS_REVIEW and costs the same as any other answer", async () => {
    const app = await makeApp();
    await fourBitVendorLine(app);
    expect((await call(app, "@ben", vendor("Nobody Ltd")))[0]).toMatchObject({ decision: "DELIVERED", value: "NEEDS_REVIEW", bits: "1.58" });
  });

  it("the audit trail charges exactly what was delivered", async () => {
    const app = await makeApp();
    await fourBitVendorLine(app);
    for (const v of ["Lamplight Analytics", "Bakelite Cloud", "Ninth Gate Software"]) await call(app, "@ben", vendor(v));
    const charged = app.store.state().chain.map((t) => (t.payload as { chargedMillibits?: number }).chargedMillibits ?? 0).reduce((x, y) => x + y, 0);
    expect(charged).toBe(3170);
  });
});
