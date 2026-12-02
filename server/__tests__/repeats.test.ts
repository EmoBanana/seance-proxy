import { describe, expect, it } from "vitest";
import { call, demoModel, makeApp } from "./helpers";

const Q = "@finops is the tools budget above RM50k?";

describe("repeats", () => {
  it("the same question twice is a REPEAT at 0 bits, with no provider call and no file read", async () => {
    const provider = demoModel();
    const app = await makeApp({ provider });
    const [first] = await call(app, "@ben", Q);
    expect(first).toMatchObject({ decision: "DELIVERED", value: "NO", bits: "1.58" });
    const callsBefore = provider.calls.length;
    app.spy.clear();
    const [again] = await call(app, "@ben", Q);
    expect(again).toMatchObject({ decision: "REPEAT", value: "NO", bits: "0.00", chargedMillibits: 0, status: "ANSWERED" });
    expect(provider.calls.length).toBe(callsBefore);
    expect(app.spy.reads()).toEqual([]);
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(1585);
  });

  it("works the same with the rules agent", async () => {
    const app = await makeApp();
    await call(app, "@ben", Q);
    const [again] = await call(app, "@ben", "@finops is the tools budget above RM50k? ");
    expect(again).toMatchObject({ decision: "REPEAT", bits: "0.00" });
  });

  it("a repeat is a tolerated reword: the same parsed question hits the cache", async () => {
    const app = await makeApp();
    await call(app, "@ben", "@finops is the tools budget above RM50k?");
    const [again] = await call(app, "@ben", "@finops tools budget over RM50k?");
    expect(again).toMatchObject({ decision: "REPEAT", value: "NO" });
  });

  it("repeats never count towards the probe detector or the line's budget", async () => {
    const app = await makeApp();
    for (let i = 0; i < 6; i++) await call(app, "@ben", Q);
    expect(app.store.state().lines["line-ben-finops"]).toMatchObject({ status: "OPEN", spentMillibits: 1585 });
  });

  it("a repeat is not charged, and the answer shows in the audit trail as a REPEAT ticket", async () => {
    const app = await makeApp();
    await call(app, "@ben", Q);
    await call(app, "@ben", Q);
    expect(app.store.state().chain.map((t) => t.type)).toEqual(["CONNECT", "DELIVERED", "REPEAT"]);
  });

  it("a new budget window clears the repeat cache: the same lookup is answered and charged again", async () => {
    const app = await makeApp();
    const V = "@finops is Lamplight Analytics an approved vendor?";
    expect((await call(app, "@ben", V))[0]).toMatchObject({ decision: "DELIVERED", value: "YES", bits: "1.58" });
    expect((await call(app, "@ben", V))[0]).toMatchObject({ decision: "REPEAT" });
    app.fakeClock.advance(7 * 86_400_000);
    expect((await call(app, "@ben", V))[0]).toMatchObject({ decision: "DELIVERED", bits: "1.58" });
  });

  it("what was revealed stays known in a new window, so a threshold repeat is still free", async () => {
    const app = await makeApp();
    await call(app, "@ben", Q);
    app.fakeClock.advance(7 * 86_400_000);
    expect((await call(app, "@ben", Q))[0]).toMatchObject({ decision: "ALREADY_KNOWN", value: "NO", bits: "0.00" });
  });

  it("when the file changes, the old answer is not repeated", async () => {
    const dir = (await import("./helpers")).copyVault("finops");
    const app = await makeApp({ folders: { "@finops": dir } });
    await call(app, "@ben", "@finops is the tools budget at least RM37k?");
    (await import("./helpers")).editFile(dir, "q4-budget.csv", (t) => t.replace(",37400,", ",30000,"));
    const [after] = await call(app, "@ben", "@finops is the tools budget at least RM37k?");
    expect(after).toMatchObject({ decision: "DELIVERED", value: "NO" });
  });
});
