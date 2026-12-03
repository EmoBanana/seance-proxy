import { describe, expect, it } from "vitest";
import { JACKS, line } from "../components/test-fixtures";
import { bannerText, decidable, hearing, requestTitle } from "./requests";

const REQ = line({ id: "line-ana-finops", status: "REQUESTED" });

describe("requests", () => {
  it("decidable keeps requested lines to a jack the viewer owns", () => {
    expect(decidable([REQ, line({ id: "x", status: "OPEN" }), line({ id: "y", status: "REQUESTED", to: "@secops" })], ["@finops"])).toEqual([REQ]);
    expect(decidable([REQ], ["@ana"])).toEqual([]);
  });
  it("titles the card: Ana asks to ring FinOps", () => {
    expect(requestTitle(REQ, JACKS)).toBe("Ana asks to ring FinOps");
  });
  it("the banner says who asks and that they are waiting for an owner", () => {
    expect(bannerText([REQ], [], JACKS)).toBe("Ana asks to ring FinOps and is waiting for an owner.");
  });
  it("the banner counts the others", () => {
    expect(bannerText([REQ, line({ id: "z", from: "@ben", status: "REQUESTED" })], [{ callId: "c", to: "@wenn", from: "@ana" }], JACKS)).toBe("Ana asks to ring FinOps, and 2 more are waiting at the exchange.");
  });
  it("the banner covers a familiar approval, and is null when nothing waits", () => {
    expect(bannerText([], [{ callId: "c", to: "@wenn", from: "@ana" }], JACKS)).toBe("Ana asks your familiar a question and is waiting for your answer.");
    expect(bannerText([], [], JACKS)).toBeNull();
  });
  it("hearing reads like a sentence", () => {
    expect(hearing(["YES", "NO"])).toBe("YES or NO");
    expect(hearing(["A", "B", "C"])).toBe("A, B or C");
  });
});
