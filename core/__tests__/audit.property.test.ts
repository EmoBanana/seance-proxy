import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appendTicket, verifyChain } from "../audit";
import type { Ticket } from "../types";

const entry = fc.record({
  type: fc.constantFrom("CONNECT", "DELIVERED", "NO_LINE", "POSSESSED", "SEALED"),
  payload: fc.dictionary(fc.string({ maxLength: 6 }), fc.oneof(fc.string({ maxLength: 8 }), fc.integer())),
  at: fc.integer({ min: 0, max: 1_000_000 }),
});

const build = (entries: { type: string; payload: unknown; at: number }[]): Ticket[] =>
  entries.reduce<Ticket[]>((c, e) => appendTicket(c, e.type, e.payload, e.at), []);

// Feature: core, Property 5: Audit
describe("P5 audit chain", () => {
  it("verifies after any sequence of appends", () => {
    fc.assert(
      fc.property(fc.array(entry, { maxLength: 20 }), (entries) => verifyChain(build(entries))),
      { numRuns: 200 },
    );
  });

  it("breaks when a ticket is changed", () => {
    fc.assert(
      fc.property(fc.array(entry, { minLength: 1, maxLength: 20 }), fc.nat(), fc.integer({ min: 1, max: 1000 }), (entries, i, delta) => {
        const chain = build(entries);
        const k = i % chain.length;
        const t = chain[k] as Ticket;
        const tampered = chain.map((x, j) => (j === k ? { ...t, at: t.at + delta } : x));
        return !verifyChain(tampered);
      }),
      { numRuns: 200 },
    );
  });

  // Dropping the newest ticket leaves a valid shorter chain; detecting that needs the head hash
  // stored elsewhere, so removal is checked for every ticket that has a successor.
  it("breaks when a ticket is removed", () => {
    fc.assert(
      fc.property(fc.array(entry, { minLength: 2, maxLength: 20 }), fc.nat(), (entries, i) => {
        const chain = build(entries);
        const k = i % (chain.length - 1);
        return !verifyChain(chain.filter((_, j) => j !== k));
      }),
      { numRuns: 200 },
    );
  });

  it("breaks when two different tickets are swapped", () => {
    fc.assert(
      fc.property(fc.array(entry, { minLength: 2, maxLength: 20 }), fc.nat(), fc.nat(), (entries, a, b) => {
        const chain = build(entries);
        const i = a % chain.length;
        const j = b % chain.length;
        fc.pre(i !== j);
        const swapped = chain.slice();
        swapped[i] = chain[j] as Ticket;
        swapped[j] = chain[i] as Ticket;
        return !verifyChain(swapped);
      }),
      { numRuns: 200 },
    );
  });

  it("verifyChain is true for the untouched chain used above", () => {
    expect(verifyChain(build([{ type: "A", payload: {}, at: 1 }]))).toBe(true);
  });
});
