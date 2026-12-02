import { describe, expect, it } from "vitest";
import { createDedupe } from "../dedupe";
import { fakeClock } from "./helpers";

describe("dedupe", () => {
  it("claims a key once", () => {
    const d = createDedupe(fakeClock().now, 1000);
    expect(d.claim("event:Ev1")).toBe(true);
    expect(d.claim("event:Ev1")).toBe(false);
    expect(d.claim("event:Ev1")).toBe(false);
  });

  it("claims the key again after the TTL", () => {
    const clock = fakeClock();
    const d = createDedupe(clock.now, 1000);
    expect(d.claim("k")).toBe(true);
    clock.advance(999);
    expect(d.claim("k")).toBe(false);
    clock.advance(1);
    expect(d.claim("k")).toBe(true);
  });

  it("keeps different keys independent (event and channel:ts)", () => {
    const d = createDedupe(fakeClock().now, 1000);
    expect(d.claim("event:Ev1")).toBe(true);
    expect(d.claim("msg:C1:1700.1")).toBe(true);
    expect(d.claim("msg:C1:1700.2")).toBe(true);
    expect(d.claim("msg:C2:1700.1")).toBe(true);
  });
});
