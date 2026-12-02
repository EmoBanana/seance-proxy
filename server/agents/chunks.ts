import path from "node:path";
import { sha256 } from "../hash";

export interface Chunk {
  file: string;
  /** A heading, `row N`, a JSON key or `part N`. Locators are structural, never cell values. */
  locator: string;
  text: string;
  sha256: string;
}

export const MAX_CONTEXT_CHARS = 6000;
const MAX_CHUNK_CHARS = 3000;

const make = (file: string, locator: string, text: string): Chunk => ({ file, locator, text, sha256: sha256(text) });

/** Markdown by heading, CSV by row with the header repeated, JSON by top-level key, other text by paragraph. */
export function chunkFile(file: string, content: string): Chunk[] {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".md") return chunkMarkdown(file, content);
  if (ext === ".csv") return chunkCsv(file, content);
  if (ext === ".json") return chunkJson(file, content);
  return content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p, i) => make(file, `part ${i + 1}`, p));
}

function chunkMarkdown(file: string, content: string): Chunk[] {
  const out: Chunk[] = [];
  let locator = "(top)";
  let lines: string[] = [];
  const flush = () => {
    const text = lines.join("\n").trim();
    if (text) out.push(make(file, locator, text));
    lines = [];
  };
  for (const line of content.split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      locator = h[1] as string;
    }
    lines.push(line);
  }
  flush();
  return out;
}

function chunkCsv(file: string, content: string): Chunk[] {
  const [header, ...rows] = content.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (!header) return [];
  return rows.map((r, i) => make(file, `row ${i + 1}`, `${header}\n${r}`));
}

function chunkJson(file: string, content: string): Chunk[] {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return content.trim() ? [make(file, "(whole file)", content.trim())] : [];
  }
  if (Array.isArray(data)) return data.map((v, i) => make(file, `item ${i + 1}`, JSON.stringify(v)));
  if (data && typeof data === "object") return Object.entries(data).map(([k, v]) => make(file, k, `${k}: ${JSON.stringify(v)}`));
  return [make(file, "(whole file)", JSON.stringify(data))];
}

const STOP = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "for", "and", "or", "our", "we", "do", "does", "it", "be", "on", "at", "this", "that", "with", "can", "has", "have"]);

export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

/** Keyword overlap between the question (plus topic) and a chunk; headings and row labels count double. */
export function scoreChunk(queryWords: ReadonlySet<string>, chunk: Chunk): number {
  const body = new Set(wordsOf(chunk.text));
  const head = new Set(wordsOf(chunk.locator));
  let s = 0;
  for (const w of queryWords) {
    if (body.has(w)) s += 1;
    if (head.has(w)) s += 2;
  }
  return s;
}

/** Best chunks first, as many as fit in about 6,000 characters. Ties keep file order. */
export function selectChunks(chunks: readonly Chunk[], question: string, topic: string, limit = MAX_CONTEXT_CHARS): Chunk[] {
  const q = new Set(wordsOf(`${question} ${topic}`));
  const ranked = chunks.map((c, i) => ({ c, i, s: scoreChunk(q, c) })).sort((a, b) => b.s - a.s || a.i - b.i);
  const useful = ranked.some((r) => r.s > 0) ? ranked.filter((r) => r.s > 0) : ranked;
  const picked: Chunk[] = [];
  let used = 0;
  for (const { c } of useful) {
    const size = Math.min(c.text.length, MAX_CHUNK_CHARS);
    if (used + size > limit && picked.length > 0) continue;
    picked.push(c);
    used += size;
  }
  return picked;
}

/** The text that goes into a prompt for one chunk. */
export const promptText = (c: Chunk): string => `[${c.file} · ${c.locator}]\n${c.text.slice(0, MAX_CHUNK_CHARS)}`;
