import { range, rm } from "./format";
import type { SecretView } from "./types";

export interface RevealedGeometry {
  /** All values are percentages of the track width. */
  segmentLeft: number;
  segmentWidth: number;
  bracketLeft: number;
  bracketWidth: number;
}

/** Track = the declared range, lit segment = what anyone could still believe, bracket = the floor width from the segment's start. */
export function revealedGeometry(s: Pick<SecretView, "declared" | "anyoneCouldKnow" | "floor">): RevealedGeometry {
  const size = Math.max(1, s.declared.hi - s.declared.lo + 1);
  const k = s.anyoneCouldKnow;
  const left = ((k.lo - s.declared.lo) / size) * 100;
  const width = ((k.hi - k.lo + 1) / size) * 100;
  const bracket = Math.min((s.floor / size) * 100, 100 - left);
  return { segmentLeft: left, segmentWidth: width, bracketLeft: left, bracketWidth: Math.max(0, bracket) };
}

export function revealedText(s: Pick<SecretView, "anyoneCouldKnow" | "floor" | "revealedBits" | "maxBits">): string {
  return `Anyone could know: ${range(s.anyoneCouldKnow.lo, s.anyoneCouldKnow.hi)} · floor ${rm(s.floor)} · ${s.revealedBits} of ${s.maxBits} bits revealed`;
}
