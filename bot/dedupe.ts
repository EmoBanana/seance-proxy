/** Remembers keys for `ttlMs`. `claim` is true the first time a key is seen and false until the TTL passes. */
export function createDedupe(now: () => number, ttlMs = 60 * 60 * 1000) {
  const seen = new Map<string, number>();
  return {
    claim(key: string): boolean {
      const t = now();
      for (const [k, at] of seen) if (t - at >= ttlMs) seen.delete(k);
      if (seen.has(key)) return false;
      seen.set(key, t);
      return true;
    },
  };
}

export type Dedupe = ReturnType<typeof createDedupe>;
