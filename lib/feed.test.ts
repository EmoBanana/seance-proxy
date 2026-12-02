import { describe, expect, it } from "vitest";
import { mergeResults } from "./feed";
import type { CallResult } from "./types";

const r = (id: string, createdAt: number, updatedAt = createdAt, status = "ANSWERED"): CallResult => ({ id, createdAt, updatedAt, status }) as CallResult;

describe("mergeResults", () => {
  it("orders newest first and de-duplicates by id", () => {
    const out = mergeResults([r("a", 1), r("b", 3)], [r("c", 2), r("a", 1)]);
    expect(out.map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("keeps the newer version of the same call", () => {
    const out = mergeResults([r("a", 1, 5, "ANSWERED")], [r("a", 1, 2, "PENDING")]);
    expect(out).toHaveLength(1);
    expect(out[0]!.status).toBe("ANSWERED");
  });
  it("shows a result only this browser knows about (the composer posted as someone else)", () => {
    expect(mergeResults([], [r("ben-call", 9)]).map((x) => x.id)).toEqual(["ben-call"]);
  });
});
