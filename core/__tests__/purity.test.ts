import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CORE = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : sources(p);
    return p.endsWith(".ts") ? [p] : [];
  });
}

describe("core purity", () => {
  const files = sources(CORE);

  it("imports node:crypto only in audit.ts", () => {
    const offenders = files.filter(
      (f) => !f.endsWith("audit.ts") && /from\s+["'](node:)?crypto["']|require\(["'](node:)?crypto["']\)/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("does no I/O, reads no clock and uses no randomness", () => {
    const banned = /Date\.now|new Date\(|Math\.random|from\s+["'](node:)?(fs|net|http|https|child_process|dns|os)["']|\bfetch\(/;
    const offenders = files.filter((f) => banned.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
