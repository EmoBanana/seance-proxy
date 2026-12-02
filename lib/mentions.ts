import type { Jack } from "./types";

export interface Candidate {
  /** What is inserted, for example "@finops". */
  handle: string;
  name: string;
  kind: "person" | "team";
  /** Other tags that also reach this jack, for example "@finance". */
  alias: boolean;
}

/** Every handle a question can use to tag someone: the jack itself and its team tags. The caller cannot tag themself. */
export function candidates(jacks: readonly Jack[], caller: string): Candidate[] {
  const out: Candidate[] = [];
  for (const j of jacks) {
    if (j.id === caller) continue;
    out.push({ handle: j.id, name: j.name, kind: j.kind, alias: false });
    for (const t of j.tags) if (t.toLowerCase() !== j.id.toLowerCase()) out.push({ handle: t, name: j.name, kind: j.kind, alias: true });
  }
  return out;
}

export interface Token {
  start: number;
  end: number;
  query: string;
}

/** The "@word" being typed right before the cursor, if any. */
export function tokenAt(text: string, cursor: number): Token | undefined {
  const before = text.slice(0, cursor);
  const m = /(^|\s)(@[A-Za-z0-9_-]*)$/.exec(before);
  if (!m) return undefined;
  const query = m[2] as string;
  return { start: cursor - query.length, end: cursor, query };
}

export function suggest(all: Candidate[], token: Token | undefined, limit = 6): Candidate[] {
  if (!token) return [];
  const q = token.query.toLowerCase();
  return all.filter((c) => c.handle.toLowerCase().startsWith(q) && c.handle.toLowerCase() !== q).slice(0, limit);
}

export function complete(text: string, token: Token, c: Candidate): { text: string; cursor: number } {
  const next = `${text.slice(0, token.start)}${c.handle} ${text.slice(token.end)}`;
  return { text: next, cursor: token.start + c.handle.length + 1 };
}
