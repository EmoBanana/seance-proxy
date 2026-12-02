import type { JackId, SealedConfig } from "./types";

/** The one reply for every sealed subject. It never depends on lines, files, secrets or what exists. */
export const SEALED_REPLY = "Can neither confirm nor deny.";

/** Lowercase, drop apostrophes, turn other punctuation into spaces, split into words. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

function termMatches(termWords: string[], textWords: string[]): boolean {
  if (termWords.length === 0) return false;
  for (let i = 0; i + termWords.length <= textWords.length; i++) {
    if (termWords.every((t, j) => (textWords[i + j] as string).startsWith(t))) return true;
  }
  return false;
}

/** True when `text` hits a sealed term that applies to everyone or to this target. */
export function isSealed(text: string, sealed: SealedConfig, target: JackId): boolean {
  const textWords = words(text);
  const terms = [...sealed.everyone, ...(sealed.byJack[target] ?? [])];
  return terms.some((term) => termMatches(words(term), textWords));
}

/** True when any topic of a line is sealed for this target; such lines cannot exist. */
export function hasSealedTopic(topics: readonly string[], sealed: SealedConfig, target: JackId): boolean {
  return topics.some((t) => isSealed(t, sealed, target));
}
