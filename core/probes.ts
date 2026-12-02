import type { Call } from "./types";

export const PROBE_WINDOW_MS = 15 * 60 * 1000;
export const PROBE_MIN_CALLS = 3;
export const PROBE_MIN_THRESHOLD_CALLS = 2;

/** An earlier call, as the probe detector sees it. */
export interface ProbeEntry {
  from: string;
  lineId: string;
  topic: string;
  text: string;
  at: number;
}

export type ProbeCall = Call & { lineId: string };

const THRESHOLD =
  /\b(?:above|over|more than|less than|under|at least|below|between)\b[\s:]*(?:(?:about|around|roughly|rm|myr|\$)\s*)*\d/i;

/** True when the text has a threshold phrase followed by a number or amount ("above RM50k"). */
export function hasThresholdPhrase(text: string): boolean {
  return THRESHOLD.test(text);
}

/**
 * The alarm. Counting the current call, flags a caller with 3 or more calls on the same line and
 * topic within 15 minutes when at least 2 of them contain a threshold phrase with a number.
 */
export function detectProbe(history: readonly ProbeEntry[], call: ProbeCall, now: number): boolean {
  const recent = history.filter(
    (h) =>
      h.from === call.from &&
      h.lineId === call.lineId &&
      h.topic === call.topic &&
      h.at <= now &&
      now - h.at <= PROBE_WINDOW_MS,
  );
  const texts = [...recent.map((h) => h.text), call.text];
  if (texts.length < PROBE_MIN_CALLS) return false;
  return texts.filter(hasThresholdPhrase).length >= PROBE_MIN_THRESHOLD_CALLS;
}
