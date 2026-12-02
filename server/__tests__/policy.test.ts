import { mkdtemp, mkdir, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadVault, NotListedError, type FileAccess } from "../vault/policy";

const vaults = path.resolve(__dirname, "../../vaults");

describe("loadVault with the sample vaults", () => {
  for (const team of ["finops", "secops", "devops"]) {
    it(`${team} policy is valid`, async () => {
      const v = await loadVault(path.join(vaults, team));
      expect(v.status.state).toBe("ok");
      expect(v.files).toBeDefined();
    });
  }

  it("lists only what the policy lists", async () => {
    const v = await loadVault(path.join(vaults, "finops"));
    expect(v.files?.modelFiles()).toEqual(["approved-vendors.md", "purchase-requests.csv"]);
    expect(v.files?.codeFiles()).toContain("q4-budget.csv");
    expect(v.files?.codeFiles()).not.toContain("ledger-raw.csv");
  });

  it("never opens a file the policy does not list", async () => {
    const seen: FileAccess[] = [];
    const v = await loadVault(path.join(vaults, "finops"), (a) => seen.push(a));
    await expect(v.files!.readCode("ledger-raw.csv")).rejects.toBeInstanceOf(NotListedError);
    await expect(v.files!.readModel("q4-budget.csv")).rejects.toBeInstanceOf(NotListedError);
    await expect(v.files!.hash("ledger-raw.csv")).rejects.toBeInstanceOf(NotListedError);
    await expect(v.files!.readCode("../secops/regions.md")).rejects.toBeInstanceOf(NotListedError);
    expect(seen).toEqual([]);
  });

  it("codeOnly files are readable by code only", async () => {
    const v = await loadVault(path.join(vaults, "finops"));
    await expect(v.files!.readCode("q4-budget.csv")).resolves.toContain("tools");
    await expect(v.files!.readModel("q4-budget.csv")).rejects.toBeInstanceOf(NotListedError);
    await expect(v.files!.readModel("approved-vendors.md")).resolves.toContain("Lamplight");
  });
});

describe("broken and missing policies", () => {
  it("disables a vault whose policy fails validation and reports the error", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    await writeFile(path.join(dir, "vault-policy.json"), JSON.stringify({ owner: "@x", modelReads: ["a.md"] }));
    await writeFile(path.join(dir, "a.md"), "SECRET-CONTENT");
    const v = await loadVault(dir);
    expect(v.status.state).toBe("error");
    expect(v.files).toBeUndefined();
    if (v.status.state === "error") expect(v.status.error).not.toContain("SECRET-CONTENT");
  });

  it("reports invalid JSON without echoing it", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    await writeFile(path.join(dir, "vault-policy.json"), "{ nope SECRET-CONTENT");
    const v = await loadVault(dir);
    expect(v.status).toEqual({ state: "error", error: "vault-policy.json is not valid JSON." });
  });

  it("rejects a policy that lists a path", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    await writeFile(path.join(dir, "vault-policy.json"), JSON.stringify({ owner: "@x", modelReads: ["../a.md"], codeOnly: [], secrets: [], questions: [] }));
    expect((await loadVault(dir)).status.state).toBe("error");
  });

  it("rejects a secret whose file is model-readable", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    const secret = { key: "k", label: "K", file: "a.csv", match: {}, column: "c", lo: 0, hi: 100, floor: 10 };
    await writeFile(path.join(dir, "vault-policy.json"), JSON.stringify({ owner: "@x", modelReads: ["a.csv"], codeOnly: [], secrets: [secret], questions: [] }));
    expect((await loadVault(dir)).status.state).toBe("error");
  });

  it("reports a missing folder", async () => {
    const v = await loadVault(path.join(os.tmpdir(), "does-not-exist-seance"));
    expect(v.status.state).toBe("error");
  });

  it("refuses a symlink that escapes the vault folder", async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), "outside-"));
    await writeFile(path.join(outside, "x.md"), "OUTSIDE");
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    await symlink(path.join(outside, "x.md"), path.join(dir, "x.md"));
    await writeFile(path.join(dir, "vault-policy.json"), JSON.stringify({ owner: "@x", modelReads: ["x.md"], codeOnly: [], secrets: [], questions: [] }));
    const v = await loadVault(dir);
    await expect(v.files!.readModel("x.md")).rejects.toBeInstanceOf(NotListedError);
  });
});

describe("a vault without a policy", () => {
  it("reads every .md, .txt, .csv and .json file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vault-"));
    for (const f of ["a.md", "b.txt", "c.csv", "d.json", "e.png"]) await writeFile(path.join(dir, f), "x");
    await mkdir(path.join(dir, "sub"));
    const v = await loadVault(dir);
    expect(v.status).toEqual({ state: "none" });
    expect(v.files?.modelFiles()).toEqual(["a.md", "b.txt", "c.csv", "d.json"]);
    await expect(v.files!.readModel("e.png")).rejects.toBeInstanceOf(NotListedError);
  });
});
