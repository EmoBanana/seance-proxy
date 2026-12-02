import { describe, expect, it } from "vitest";
import { ComputeError, computeAnswer, parseCsv, parseMarkdownTables, scaled } from "../agents/compute";
import { parseQuestion } from "../agents/parse";
import type { Params } from "../agents/types";
import type { Line } from "../../core/types";
import { copyVault, editFile, FakeProvider, llmOf, sampleVault, seededState, SpyFiles } from "./helpers";

async function run(team: "finops" | "devops", lineId: string, reply: Record<string, unknown>, folder?: string) {
  const spy = new SpyFiles();
  const vault = await sampleVault(team, spy.observer, folder);
  const state = await seededState();
  const policy = vault.status.state === "ok" ? vault.status.policy : undefined;
  const out = await parseQuestion({
    text: "q", line: state.lines[lineId] as Line, policy, files: vault.files, sealedSubjects: [],
    llm: llmOf(new FakeProvider("ollama", () => reply)),
  });
  const result = () => computeAnswer({ parsed: out.parsed, template: out.template, params: out.params as Params, policy, files: vault.files! });
  return { out, result, spy };
}

const budget = (amount: number, comparison: string, category = "tools") => ({
  topic: "budget", questionId: "budget_left_at_least", params: { category, amount, comparison }, sealedSubject: "NONE",
});
const vendor = (v: string) => ({ topic: "vendor", questionId: "vendor_approved", params: { vendor: v }, sealedSubject: "NONE" });
const quote = (users: number, region = "EU", sla = "99.9") => ({ topic: "pricing", questionId: "quote_monthly", params: { users, region, sla }, sealedSubject: "NONE" });

describe("threshold", () => {
  it.each([
    [50001, "above", "NO"],
    [25001, "above", "YES"],
    [37400, "at_least", "YES"],
    [37401, "at_least", "NO"],
    [50000, "below", "YES"],
    [25000, "below", "NO"],
  ])("tools (37,400 left) x=%s %s -> %s", async (amount, comparison, expected) => {
    const r = await run("finops", "line-ben-finops", budget(amount, comparison));
    expect((await r.result()).value).toBe(expected);
  });

  it("returns evidence of file, locator and the row's hash, never the row", async () => {
    const r = await run("finops", "line-ben-finops", budget(50001, "above"));
    const res = await r.result();
    expect(res.evidence).toHaveLength(1);
    expect(res.evidence[0]).toMatchObject({ file: "q4-budget.csv", locator: "category=tools" });
    expect(res.evidence[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(res)).not.toMatch(/37400|82600|120000/);
  });

  it("reads only the codeOnly file", async () => {
    const r = await run("finops", "line-ben-finops", budget(1, "above"));
    r.spy.clear();
    await r.result();
    expect(r.spy.reads()).toEqual(["q4-budget.csv"]);
  });

  it("a value that is not a whole number is an error without content", async () => {
    const dir = copyVault("finops");
    editFile(dir, "q4-budget.csv", (t) => t.replace(",37400,", ",37400.50,"));
    const r = await run("finops", "line-ben-finops", budget(1, "above"), dir);
    await expect(r.result()).rejects.toMatchObject({ code: "NOT_WHOLE_NUMBER" });
    await r.result().catch((e: Error) => expect(e.message).not.toMatch(/37400/));
  });

  it("a missing row or a missing file is an error", async () => {
    const dir = copyVault("finops");
    editFile(dir, "q4-budget.csv", (t) => t.replace(/^2026-Q4,tools.*$/m, ""));
    await expect((await run("finops", "line-ben-finops", budget(1, "above"), dir)).result()).rejects.toMatchObject({ code: "NO_ROW" });
    const gone = copyVault("finops");
    const r = await run("finops", "line-ben-finops", budget(1, "above"), gone);
    const { rm } = await import("node:fs/promises");
    await rm(`${gone}/q4-budget.csv`);
    await expect(r.result()).rejects.toMatchObject({ code: "UNREADABLE" });
  });
});

describe("lookup", () => {
  it.each([
    ["Lamplight Analytics", "YES"],
    ["  lamplight analytics ", "YES"],
    ["Hollow Oak Training", "NO"],
    ["Ninth Gate Software", "NO"],
    ["Totally Unknown Co", "NEEDS_REVIEW"],
  ])("%s -> %s", async (v, expected) => {
    expect((await (await run("finops", "line-ben-finops", vendor(v))).result()).value).toBe(expected);
  });
  it("returns evidence without the row", async () => {
    const res = await (await run("finops", "line-ben-finops", vendor("Lamplight Analytics"))).result();
    expect(res.evidence[0]).toMatchObject({ file: "approved-vendors.md", locator: "Vendor=Lamplight Analytics" });
    expect(JSON.stringify(res)).not.toMatch(/2027|Tools/);
  });
  it("a missing vendor still has evidence of what was consulted", async () => {
    const res = await (await run("finops", "line-ben-finops", vendor("Nobody Ltd"))).result();
    expect(res.evidence[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("quote", () => {
  it("EU, 99.9, 500 users -> QUOTE_RM12K (cost 8,200, needed 11,070)", async () => {
    expect((await (await run("devops", "line-ana-devops", quote(500))).result()).value).toBe("QUOTE_RM12K");
  });
  it("EU 99.9 with 1 user: cost 2,611.20, needed 3,525.12 -> QUOTE_RM6K", async () => {
    expect((await (await run("devops", "line-ana-devops", quote(1))).result()).value).toBe("QUOTE_RM6K");
  });
  it("grid boundaries: just under and just over", async () => {
    // EU 99.5: base 1800 + 9.50 × n, margin 0.35 -> needed = (1800 + 9.5n) × 1.35
    // n=200: cost 3700, needed 4995 -> RM6K.  n=100: cost 2750, needed 3712.5 -> RM6K.  n=0 is invalid.
    expect((await (await run("devops", "line-ana-devops", quote(200, "EU", "99.5"))).result()).value).toBe("QUOTE_RM6K");
    // n=1: cost 1809.5, needed 2442.825 -> RM3K
    expect((await (await run("devops", "line-ana-devops", quote(1, "EU", "99.5"))).result()).value).toBe("QUOTE_RM3K");
  });
  it("2,000 users -> CUSTOM_QUOTE (cost 25,000, needed 33,750)", async () => {
    expect((await (await run("devops", "line-ana-devops", quote(2000))).result()).value).toBe("CUSTOM_QUOTE");
  });
  it("never returns the cost, the margin, needed or the row", async () => {
    const res = await (await run("devops", "line-ana-devops", quote(500))).result();
    expect(Object.keys(res).sort()).toEqual(["evidence", "value"]);
    expect(res.evidence[0]).toMatchObject({ file: "unit-costs.csv", locator: "region=EU,sla=99.9" });
    expect(JSON.stringify(res)).not.toMatch(/8200|11070|11\.20|0\.35|2600/);
  });
  it("opens only unit-costs.csv, never the cloud invoice", async () => {
    const r = await run("devops", "line-ana-devops", quote(500));
    await r.result();
    expect(r.spy.opened()).not.toContain("cloud-invoice-2026-11.csv");
    expect(r.spy.reads()).toEqual(["unit-costs.csv"]);
  });
  it("integer arithmetic: exactly on the grid price rounds to that price", async () => {
    const dir = copyVault("devops");
    // base 6000/1.5 = 4000; margin 0.5 -> needed exactly 6000 with 0 per-user
    editFile(dir, "unit-costs.csv", (t) => t.replace("EU,99.9,2600,11.20,0.35", "EU,99.9,4000,0.00,0.50"));
    expect((await (await run("devops", "line-ana-devops", quote(10), dir)).result()).value).toBe("QUOTE_RM6K");
    editFile(dir, "unit-costs.csv", (t) => t.replace("EU,99.9,4000,0.00,0.50", "EU,99.9,4000.01,0.00,0.50"));
    expect((await (await run("devops", "line-ana-devops", quote(10), dir)).result()).value).toBe("QUOTE_RM12K");
  });
});

describe("helpers", () => {
  it("parseCsv handles quotes and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]);
  });
  it("parseMarkdownTables finds the table with the column", () => {
    const rows = parseMarkdownTables("# T\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\ntext\n\n| Vendor | Status |\n|---|---|\n| X | Approved |\n", "Vendor");
    expect(rows).toEqual([{ vendor: "X", status: "Approved" }]);
  });
  it("scaled rejects extra decimals and junk", () => {
    expect(scaled("9.50", 2)).toBe(950n);
    expect(scaled("1800", 2)).toBe(180000n);
    expect(() => scaled("9.505", 2)).toThrow(ComputeError);
    expect(() => scaled("-1", 2)).toThrow(ComputeError);
    expect(() => scaled("abc", 2)).toThrow(ComputeError);
  });
});
