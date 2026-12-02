import { describe, expect, it } from "vitest";
import { usableViewer, viewersFor } from "./viewer";

describe("viewer", () => {
  it("offers the six viewers locally and no Admin in sandbox", () => {
    expect(viewersFor("local").map((v) => v.label)).toEqual(["Admin", "Ana", "Ben", "Wenn", "FinOps", "SecOps"]);
    expect(viewersFor("sandbox").map((v) => v.label)).toEqual(["Ana", "Ben", "Wenn", "FinOps", "SecOps"]);
  });
  it("ignores a stored admin in sandbox and unknown values everywhere", () => {
    expect(usableViewer("admin", "sandbox")).toBeUndefined();
    expect(usableViewer("admin", "local")).toBe("admin");
    expect(usableViewer("@finops", "sandbox")).toBe("@finops");
    expect(usableViewer("@evil", "local")).toBeUndefined();
    expect(usableViewer(null, "local")).toBeUndefined();
  });
});
