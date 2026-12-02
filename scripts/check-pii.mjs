#!/usr/bin/env node
// Fails (exit 1) when sample data holds anything that looks like real personal data.
// Usage: node scripts/check-pii.mjs [rootDir]   (default: current directory)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const DIRS = ["data", "vaults", "db"];
const SKIP = new Set(["node_modules", ".git"]);
const BINARY = /\.(db|sqlite|sqlite3|png|jpe?g|gif|webp|ico|pdf|zip|gz)$/i;

const RULES = [
  { name: "MyKad-like number", re: /\b\d{6}-\d{2}-\d{4}\b/ },
  // Malaysian mobile (01x) and landline numbers, local or +60 form, with optional dashes or spaces.
  { name: "Malaysian phone number", re: /(?<![\w.])(?:\+?60[-\s]?|0)(?:1\d[-\s]?\d{3,4}[-\s]?\d{4}|[3-9][-\s]?\d{3,4}[-\s]?\d{4})(?![\w.])/ },
  { name: "16-digit number", re: /(?<!\d)(?:\d{16}|\d{4}([-\s])\d{4}\1\d{4}\1\d{4})(?!\d)/ },
];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (!BINARY.test(name)) yield p;
  }
}

export function scan(root) {
  const findings = [];
  for (const d of DIRS) {
    const dir = join(root, d);
    if (!existsSync(dir)) continue;
    for (const file of walk(dir)) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((text, i) => {
        const where = `${relative(root, file)}:${i + 1}`;
        for (const rule of RULES) if (rule.re.test(text)) findings.push(`${where}: ${rule.name}`);
        for (const m of text.matchAll(EMAIL)) {
          if (!m[0].toLowerCase().endsWith("@example.com")) findings.push(`${where}: email not ending in @example.com`);
        }
      });
    }
  }
  return findings;
}

const root = resolve(process.argv[2] ?? ".");
const findings = scan(root);
if (findings.length) {
  for (const f of findings) console.error(f);
  console.error(`check:pii found ${findings.length} problem(s).`);
  process.exit(1);
}
console.log("check:pii: clean");
