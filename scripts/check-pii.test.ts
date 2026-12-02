import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = join(__dirname, "check-pii.mjs");
const dirs: string[] = [];

function run(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "pii-"));
  dirs.push(root);
  for (const [name, text] of Object.entries(files)) {
    const p = join(root, name);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, text);
  }
  const r = spawnSync("node", [SCRIPT, root], { encoding: "utf8" });
  return { code: r.status, err: r.stderr };
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("check-pii", () => {
  it("passes clean sample data and missing folders", () => {
    const r = run({
      "data/people.json": '{"email":"ana@example.com","handle":"@ana"}',
      "vaults/a/ledger.csv": "date,amount\n2026-11-01,37400\n2026-11-02,1200.50",
    });
    expect(r.code).toBe(0);
    expect(run({}).code).toBe(0);
  });

  it.each([
    ["MyKad-like number", "id: 900101-14-5678"],
    ["mobile number", "call 012-3456789"],
    ["+60 mobile", "call +60 12-345 6789"],
    ["landline", "call 03-1234 5678"],
    ["real email", "mail ana@gmail.com"],
    ["16-digit number", "card 4111111111111111"],
    ["grouped card number", "card 4111 1111 1111 1111"],
  ])("fails on a %s and prints file and line", (_name, line) => {
    const r = run({ "vaults/finops/notes.md": `ok\n${line}\n` });
    expect(r.code).toBe(1);
    expect(r.err).toContain("vaults/finops/notes.md:2");
  });

  it("checks db/ and data/ as well", () => {
    expect(run({ "db/seed.sql": "insert 'bob@corp.my'" }).code).toBe(1);
    expect(run({ "data/lines.json": "900101-14-5678" }).code).toBe(1);
  });

  it("ignores folders it is not asked to scan", () => {
    expect(run({ "notes/readme.md": "900101-14-5678" }).code).toBe(0);
  });
});
