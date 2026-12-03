import { describe, expect, it } from "vitest";
import { line } from "../components/test-fixtures";
import { navBadges } from "./nav";

describe("navBadges", () => {
  const base = { requests: [line({ status: "REQUESTED" })], approvals: [], owns: ["@finops"], lines: [line({ status: "POSSESSED" }), line({ id: "b", status: "OPEN" })] };
  it("counts the requests the viewer may decide, the approvals waiting for them and the possessed lines", () => {
    expect(navBadges(base)).toEqual({ waiting: 1, possessed: 1 });
    expect(navBadges({ ...base, approvals: [{ callId: "c", to: "@wenn", from: "@ana" }] }).waiting).toBe(2);
  });
  it("does not count a request the viewer cannot decide", () => {
    expect(navBadges({ ...base, owns: ["@ana"] }).waiting).toBe(0);
  });
  it("is zero before the first state arrives", () => {
    expect(navBadges(undefined)).toEqual({ waiting: 0, possessed: 0 });
  });
});
