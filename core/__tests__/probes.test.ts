import { describe, expect, it } from "vitest";
import { detectProbe, hasThresholdPhrase, type ProbeCall, type ProbeEntry } from "../probes";

const MIN = 60_000;
const NOW = 100 * MIN;
const entry = (text: string, minsAgo: number, over: Partial<ProbeEntry> = {}): ProbeEntry => ({
  from: "@ben",
  lineId: "L1",
  topic: "tools",
  text,
  at: NOW - minsAgo * MIN,
  ...over,
});
const call = (text: string, over: Partial<ProbeCall> = {}): ProbeCall => ({
  id: "C",
  from: "@ben",
  to: "@finops",
  topic: "tools",
  lineId: "L1",
  text,
  ...over,
});

describe("hasThresholdPhrase", () => {
  it.each([
    "is it above RM50k?",
    "over 50,000?",
    "more than RM 37.5k",
    "less than 20k",
    "under RM10k",
    "at least RM60k left",
    "below 5000",
    "between 10,000 and 20,000",
    "ABOVE rm50k",
  ])("matches %s", (t) => expect(hasThresholdPhrase(t)).toBe(true));

  it.each(["is the release on track?", "above average?", "is it over?", "what is the number 50000"])(
    "does not match %s",
    (t) => expect(hasThresholdPhrase(t)).toBe(false),
  );
});

describe("detectProbe", () => {
  const two = [entry("above RM50k?", 5), entry("above RM25k?", 3)];

  it("flags 3 calls in 15 minutes with 2 threshold phrases", () => {
    expect(detectProbe(two, call("is it fine?"), NOW)).toBe(true);
    expect(detectProbe([entry("hello", 5), entry("above RM25k?", 3)], call("below RM40k?"), NOW)).toBe(true);
  });

  it("does not flag fewer than 3 calls", () => {
    expect(detectProbe([entry("above RM50k?", 3)], call("above RM25k?"), NOW)).toBe(false);
  });

  it("does not flag when fewer than 2 calls carry a threshold phrase", () => {
    expect(detectProbe([entry("hello", 5), entry("how are you", 3)], call("above RM25k?"), NOW)).toBe(false);
  });

  it("uses a 15 minute window, inclusive", () => {
    expect(detectProbe([entry("above RM50k?", 15), entry("above RM25k?", 3)], call("x"), NOW)).toBe(true);
    expect(detectProbe([entry("above RM50k?", 16), entry("above RM25k?", 3)], call("x"), NOW)).toBe(false);
  });

  it("ignores other callers, lines and topics", () => {
    expect(detectProbe(two.map((e) => ({ ...e, from: "@ana" })), call("x"), NOW)).toBe(false);
    expect(detectProbe(two.map((e) => ({ ...e, lineId: "L2" })), call("x"), NOW)).toBe(false);
    expect(detectProbe(two.map((e) => ({ ...e, topic: "other" })), call("x"), NOW)).toBe(false);
  });

  it("does not mutate its inputs", () => {
    const h = [...two];
    detectProbe(h, call("x"), NOW);
    expect(h).toEqual(two);
  });
});
