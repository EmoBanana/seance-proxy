export const rm = (n: number): string => `RM${n.toLocaleString("en-US")}`;
export const range = (lo: number, hi: number): string => `${rm(lo)}–${hi.toLocaleString("en-US")}`;

/** "12.00" → "12", "9.41" stays. Display only; the server's value is not changed. */
export const trimBits = (bits: string): string => bits.replace(/\.00$/, "");

export function clock(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function dateTime(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} ${clock(ms)}`;
}

export const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const shortHash = (h: string): string => h.slice(0, 8);

/** Words for a display name from a jack: "@finops" → "finops". */
export const bare = (jack: string): string => jack.replace(/^@/, "");

import type { Jack } from "./types";

/** Display name for a jack ("@finops" → "FinOps"), falling back to the bare handle. */
export const nameOf = (jacks: readonly Jack[] | undefined, id: string): string => jacks?.find((j) => j.id === id)?.name ?? bare(id);

/** "YES/NO" */
export const slash = (answers: readonly string[]): string => answers.join("/");

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "Tools budget left (Q4)" → "tools budget" */
export const secretNoun = (label: string): string => label.replace(/\s+left\b.*$/i, "").trim().toLowerCase();
