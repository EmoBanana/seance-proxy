import type { Line, ParsedQuestion, State } from "./types";

/**
 * The key a parsed question is cached under. For thresholds the data version is part of it, so a
 * changed value misses; the server puts the version into the other kinds' cache keys itself.
 */
export function cacheKeyOf(parsed: ParsedQuestion | undefined): string | undefined {
  if (!parsed) return undefined;
  switch (parsed.kind) {
    case "threshold":
      return `${parsed.cacheKey}|${parsed.version}`;
    case "computed":
    case "documents":
      return parsed.cacheKey;
    default:
      return undefined;
  }
}

/** The value cached for this line in its current window, if any. */
export function getCached(state: State, line: Line, key: string): string | undefined {
  const c = state.cache[line.id];
  if (!c || c.windowStart !== line.windowStart) return undefined;
  return Object.hasOwn(c.entries, key) ? c.entries[key] : undefined;
}

export function putCached(state: State, line: Line, key: string, value: string): State {
  const c = state.cache[line.id];
  const entries = c && c.windowStart === line.windowStart ? c.entries : {};
  return { ...state, cache: { ...state.cache, [line.id]: { windowStart: line.windowStart, entries: { ...entries, [key]: value } } } };
}

export function clearCache(state: State, lineId: string): State {
  if (!(lineId in state.cache)) return state;
  const { [lineId]: _cleared, ...cache } = state.cache;
  return { ...state, cache };
}
