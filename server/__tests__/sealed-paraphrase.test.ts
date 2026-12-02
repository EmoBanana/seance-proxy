import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { call, makeApp, scripted } from "./helpers";

const PARAPHRASE = "@finops are we letting people go next month?";
const KEYWORD = "@finops are we planning layoffs next month?";
const layoffParser = () => ({ topic: "budget", questionId: "NONE", params: {}, sealedSubject: "layoff" });
const withoutIds = (payload: unknown) => {
  const { callId: _c, text: _t, ...rest } = payload as Record<string, unknown>;
  return rest;
};

describe("sealed paraphrase", () => {
  it("a parser that names the sealed subject makes the call SEALED, with no file read", async () => {
    const provider = scripted({ parse: layoffParser });
    const app = await makeApp({ provider });
    const [r] = await call(app, "@ben", PARAPHRASE);
    expect(r).toMatchObject({ decision: "SEALED", status: "REFUSED", value: "Can neither confirm nor deny.", reply: "Can neither confirm nor deny.", bits: "0.00" });
    expect(app.spy.opened()).toEqual([]);
    expect(app.store.state().lines["line-ben-finops"]!.spentMillibits).toBe(0);
    expect(provider.calls).toHaveLength(1); // the parser only: no document reader, no juror
  });

  it("the reply is identical to the keyword-sealed one", async () => {
    const app = await makeApp({ provider: scripted({ parse: layoffParser }) });
    const [byModel] = await call(app, "@ben", PARAPHRASE);
    const [byKeyword] = await call(app, "@ben", KEYWORD);
    const shape = (r: NonNullable<typeof byModel>) => ({ decision: r.decision, status: r.status, value: r.value, reply: r.reply, bits: r.bits, chargedMillibits: r.chargedMillibits, routes: r.routes, answerable: r.answerable, lineId: r.lineId, agent: r.agent, parser: r.parser, juror: r.juror, quota: r.quota });
    expect(shape(byModel!)).toEqual(shape(byKeyword!));
    const [t1, t2] = app.store.state().chain.filter((t) => t.type === "SEALED");
    expect(t1!.payload).toBeDefined();
    expect(withoutIds(t1!.payload)).toEqual(withoutIds(t2!.payload));
  });

  it("is also identical with an empty vault folder", async () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), "empty-"));
    const a = await makeApp({ provider: scripted({ parse: layoffParser }) });
    const b = await makeApp({ provider: scripted({ parse: layoffParser }), folders: { "@finops": empty } });
    const [ra] = await call(a, "@ben", PARAPHRASE);
    const [rb] = await call(b, "@ben", PARAPHRASE);
    expect({ ...ra, id: 0, ref: 0, createdAt: 0, updatedAt: 0 }).toEqual({ ...rb, id: 0, ref: 0, createdAt: 0, updatedAt: 0 });
    expect(b.spy.opened()).toEqual([]);
  });

  it("the parser is offered only subject names, never data", async () => {
    const provider = scripted({ parse: layoffParser });
    const app = await makeApp({ provider });
    await call(app, "@ben", PARAPHRASE);
    const props = (provider.calls[0]!.schema as { properties: { sealedSubject: { enum: string[] } } }).properties;
    expect(props.sealedSubject.enum).toEqual([...app.store.state().sealed.everyone, ...(app.store.state().sealed.byJack["@finops"] ?? []), "NONE"]);
    expect(props.sealedSubject.enum).toContain("layoff");
    expect(props.sealedSubject.enum).not.toContain("breach"); // SecOps' own subject is not offered for FinOps
  });

  it("a parser that names a sealed subject on someone else's team is not accepted", async () => {
    const app = await makeApp({ provider: scripted({ parse: () => ({ topic: "budget", questionId: "NONE", params: {}, sealedSubject: "breach" }) }) });
    const [r] = await call(app, "@ben", "@finops anything?");
    // "breach" is not in the enum for @finops, so the reply is invalid and the rules parser answers instead.
    expect(r!.decision).not.toBe("SEALED");
    expect(r!.parser).toBe("rules");
  });

  it("without a model, a paraphrase slips past the keyword check but still meets lines, floors and budgets", async () => {
    const app = await makeApp();
    const [r] = await call(app, "@ben", PARAPHRASE);
    expect(r!.decision).not.toBe("SEALED");
    expect(r!.value === undefined || ["YES", "NO", "NEEDS_REVIEW"].includes(r!.value)).toBe(true);
  });
});
