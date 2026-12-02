import { describe, expect, it } from "vitest";
import { appendTicket, canonicalJson, GENESIS_HASH, verifyChain } from "../audit";
import type { Ticket } from "../types";

describe("canonicalJson", () => {
  it("sorts keys recursively and drops undefined members", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: undefined, b: [3, { z: 1, y: 2 }] } })).toBe(
      '{"a":{"b":[3,{"y":2,"z":1}],"d":2},"b":1}',
    );
  });
});

describe("audit chain", () => {
  it("starts from the genesis hash and links tickets", () => {
    const one = appendTicket([], "A", { n: 1 }, 10);
    const two = appendTicket(one, "B", { n: 2 }, 20);
    expect(one[0]?.prev).toBe(GENESIS_HASH);
    expect(two[1]?.prev).toBe(one[0]?.hash);
    expect(verifyChain(two)).toBe(true);
    expect(verifyChain([])).toBe(true);
  });

  it("does not mutate the input chain", () => {
    const one = appendTicket([], "A", {}, 1);
    const copy = JSON.stringify(one);
    appendTicket(one, "B", {}, 2);
    expect(JSON.stringify(one)).toBe(copy);
  });

  it("is independent of payload key order", () => {
    const a = appendTicket([], "A", { x: 1, y: 2 }, 5);
    const b = appendTicket([], "A", { y: 2, x: 1 }, 5);
    expect(a[0]?.hash).toBe(b[0]?.hash);
  });

  it("detects a changed ticket", () => {
    const chain = appendTicket(appendTicket([], "A", { n: 1 }, 1), "B", { n: 2 }, 2);
    const bad: Ticket[] = [{ ...(chain[0] as Ticket), payload: { n: 9 } }, chain[1] as Ticket];
    expect(verifyChain(bad)).toBe(false);
  });
});
