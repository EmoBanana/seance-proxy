import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Builds the app with a sentinel GEMINI_API_KEY in the environment, then searches the browser bundle for it.
 * If any code inlined the key into client code, it would appear under `static/`.
 */
const ROOT = path.resolve(__dirname, "..");
const DIST = ".next-leak";
const SENTINEL = "SEANCE_BUNDLE_SENTINEL_7c2e91ab40d3";

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

const forms = (s: string) => [s, encodeURIComponent(s), Buffer.from(s).toString("base64"), JSON.stringify(s).slice(1, -1)];

describe("the Gemini key is not in the built client bundle", () => {
  beforeAll(() => {
    rmSync(path.join(ROOT, DIST), { recursive: true, force: true });
    execFileSync("npx", ["next", "build"], {
      cwd: ROOT,
      stdio: "pipe",
      timeout: 250_000,
      env: {
        ...process.env,
        SEANCE_DIST_DIR: DIST,
        MODE: "sandbox",
        LLM_PROVIDER: "gemini",
        GEMINI_API_KEY: SENTINEL,
        DEMO_ADMIN_TOKEN: `${SENTINEL}_ADMIN`,
        FAMILIAR_TOKEN_WENN: `${SENTINEL}_FAMILIAR`,
        NEXT_TELEMETRY_DISABLED: "1",
      },
    });
  });

  it("builds a bundle to search", () => {
    const files = [...walk(path.join(ROOT, DIST, "static"))];
    expect(files.length).toBeGreaterThan(3);
    expect(files.some((f) => f.endsWith(".js"))).toBe(true);
  });

  it(".next/static holds neither the key nor any other server secret", () => {
    const needles = forms(SENTINEL);
    let scanned = 0;
    for (const file of walk(path.join(ROOT, DIST, "static"))) {
      const text = readFileSync(file, "utf8");
      scanned++;
      for (const n of needles) expect(text.includes(n), `${path.relative(ROOT, file)} contains the sentinel`).toBe(false);
      expect(text.includes("GEMINI_API_KEY"), `${path.relative(ROOT, file)} names the key variable`).toBe(false);
    }
    expect(scanned).toBeGreaterThan(3);
  });

  it("the prerendered pages and their data do not contain it either", () => {
    const app = path.join(ROOT, DIST, "server", "app");
    expect(existsSync(app)).toBe(true);
    for (const file of walk(app)) {
      if (!/\.(html|rsc|segment|json|meta)$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      for (const n of forms(SENTINEL)) expect(text.includes(n), `${path.relative(ROOT, file)} contains the sentinel`).toBe(false);
    }
  });
});
