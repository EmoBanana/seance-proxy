import type { Evidence, ParsedQuestion } from "../../core/types";
import { sha256, canonical } from "../hash";
import type { LookupTemplate, Policy, QuoteTemplate, SecretDecl, Template, VaultFiles } from "../vault/policy";
import type { Params } from "./types";

/** Why plain code could not answer. The code names a problem; it never carries a file value. */
export type ComputeCode = "UNREADABLE" | "NO_ROW" | "NO_COLUMN" | "NOT_WHOLE_NUMBER" | "BAD_NUMBER" | "BAD_PARAMS" | "UNMAPPED" | "NO_TABLE";

export class ComputeError extends Error {
  constructor(readonly code: ComputeCode) {
    super(`Could not compute an answer (${code}).`);
    this.name = "ComputeError";
  }
}

export interface ComputeResult {
  value: string;
  /** File, locator and the hash of the row used. Never the row. */
  evidence: Evidence[];
}

type Row = Record<string, string>;

/** CSV with quoted fields, doubled quotes and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const lc = (s: string) => s.trim().toLowerCase();

function toRows(table: string[][]): Row[] {
  const [header, ...body] = table;
  if (!header) return [];
  const names = header.map((h) => lc(h));
  return body.map((cells) => Object.fromEntries(names.map((n, i) => [n, (cells[i] ?? "").trim()])));
}

/** Rows of the first Markdown pipe table that has `needColumn`. */
export function parseMarkdownTables(text: string, needColumn: string): Row[] {
  const tables: string[][][] = [];
  let current: string[][] = [];
  const flush = () => {
    if (current.length) tables.push(current);
    current = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith("|")) {
      flush();
      continue;
    }
    const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
    current.push(cells);
  }
  flush();
  for (const tb of tables) {
    const rows = toRows(tb);
    if (tb[0]?.some((h) => lc(h) === lc(needColumn))) return rows;
  }
  return [];
}

const fill = (template: string, params: Record<string, string | number | undefined>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ""));

async function readText(files: VaultFiles, name: string): Promise<string> {
  try {
    return await files.readCode(name);
  } catch {
    throw new ComputeError("UNREADABLE");
  }
}

function findRow(rows: Row[], match: Record<string, string>): Row {
  const row = rows.find((r) => Object.entries(match).every(([k, v]) => r[lc(k)] !== undefined && lc(r[lc(k)] as string) === lc(v)));
  if (!row) throw new ComputeError("NO_ROW");
  return row;
}

const column = (row: Row, name: string): string => {
  const v = row[lc(name)];
  if (v === undefined) throw new ComputeError("NO_COLUMN");
  return v;
};

export const locatorOf = (match: Record<string, string>): string =>
  Object.entries(match)
    .map(([k, v]) => `${k}=${v}`)
    .join(",");

const evidenceOf = (file: string, locator: string, row: Row): Evidence[] => [{ file, locator, sha256: sha256(canonical(row)) }];

/** "9.50" with scale 2 is 950. Rejects more decimals than the scale, signs and junk. */
export function scaled(text: string, scale: number): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text.trim().replace(/,/g, ""));
  if (!m) throw new ComputeError("BAD_NUMBER");
  const frac = m[2] ?? "";
  if (frac.length > scale) throw new ComputeError("BAD_NUMBER");
  return BigInt(m[1] + frac.padEnd(scale, "0"));
}

function wholeRinggit(text: string): number {
  const t = text.trim();
  if (!/^\d{1,3}(,\d{3})+$|^\d+$/.test(t)) throw new ComputeError("NOT_WHOLE_NUMBER");
  const n = Number(t.replace(/,/g, ""));
  if (!Number.isSafeInteger(n)) throw new ComputeError("NOT_WHOLE_NUMBER");
  return n;
}

async function thresholdAnswer(parsed: Extract<ParsedQuestion, { kind: "threshold" }>, policy: Policy, files: VaultFiles): Promise<ComputeResult> {
  const secret: SecretDecl | undefined = policy.secrets.find((s) => s.key === parsed.secretKey);
  if (!secret) throw new ComputeError("BAD_PARAMS");
  const rows = toRows(parseCsv(await readText(files, secret.file)));
  const row = findRow(rows, secret.match);
  const value = wholeRinggit(column(row, secret.column));
  const atLeast = value >= parsed.x;
  const yes = atLeast !== parsed.negate;
  return { value: yes ? parsed.yes : parsed.no, evidence: evidenceOf(secret.file, locatorOf(secret.match), row) };
}

async function lookupAnswer(t: LookupTemplate, params: Params, files: VaultFiles): Promise<ComputeResult> {
  const key = params.vendor?.trim();
  if (!key) throw new ComputeError("BAD_PARAMS");
  const text = await readText(files, t.file);
  const rows = t.file.toLowerCase().endsWith(".csv") ? toRows(parseCsv(text)) : parseMarkdownTables(text, t.keyColumn);
  if (rows.length === 0) throw new ComputeError("NO_TABLE");
  const locator = `${t.keyColumn}=${key}`;
  const row = rows.find((r) => r[lc(t.keyColumn)] !== undefined && lc(r[lc(t.keyColumn)] as string) === lc(key));
  if (!row) return { value: t.notFound, evidence: [{ file: t.file, locator, sha256: sha256(text) }] };
  const cell = column(row, t.valueColumn);
  const entry = Object.entries(t.map).find(([k]) => k !== "*" && lc(k) === lc(cell));
  const value = entry?.[1] ?? t.map["*"];
  if (value === undefined) throw new ComputeError("UNMAPPED");
  return { value, evidence: evidenceOf(t.file, locator, row) };
}

/**
 * `cost = base + perUser × users`, `needed = cost × (1 + margin)`, answered with the smallest grid price at or above
 * `needed`, else `above`. Integer arithmetic (cents, and margin in ten-thousandths). The cost, the margin and `needed`
 * exist only inside this function.
 */
async function quoteAnswer(t: QuoteTemplate, params: Params, files: VaultFiles): Promise<ComputeResult> {
  const users = params.users;
  if (!Number.isSafeInteger(users) || (users as number) < 1 || !params.region || !params.sla) throw new ComputeError("BAD_PARAMS");
  const values = { region: params.region, sla: params.sla };
  const match = Object.fromEntries(Object.entries(t.match).map(([k, v]) => [k, fill(v, values)]));
  const row = findRow(toRows(parseCsv(await readText(files, t.file))), match);
  const baseCents = scaled(column(row, t.cost.base), 2);
  const perUserCents = scaled(column(row, t.cost.perUser), 2);
  const marginBp = scaled(column(row, t.margin), 4);
  const costCents = baseCents + perUserCents * BigInt(users as number);
  const neededScaled = costCents * (10_000n + marginBp); // cents × 10,000
  const grid = [...t.grid].sort((a, b) => a.price - b.price);
  const hit = grid.find((g) => BigInt(g.price) * 100n * 10_000n >= neededScaled);
  return { value: hit ? hit.answer : t.above, evidence: evidenceOf(t.file, locatorOf(match), row) };
}

export interface ComputeInput {
  parsed: ParsedQuestion;
  template: Template | undefined;
  params: Params;
  policy: Policy | undefined;
  files: VaultFiles;
}

/** Plain code answers a template question from a vault file. No model is involved. */
export async function computeAnswer(input: ComputeInput): Promise<ComputeResult> {
  const { parsed, template, params, policy, files } = input;
  if (!policy) throw new ComputeError("BAD_PARAMS");
  if (parsed.kind === "threshold") return thresholdAnswer(parsed, policy, files);
  if (parsed.kind !== "computed" || !template) throw new ComputeError("BAD_PARAMS");
  if (template.kind === "lookup") return lookupAnswer(template, params, files);
  if (template.kind === "quote") return quoteAnswer(template, params, files);
  throw new ComputeError("BAD_PARAMS");
}
