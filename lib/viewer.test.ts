import { describe, expect, it } from "vitest";
import { JACKS } from "@/components/test-fixtures";
import { defaultViewer, usableViewer, viewerOptions } from "./viewer";

describe("viewer", () => {
  it("options follow the jacks: people in state order, then teams, DevOps included", () => {
    expect(viewerOptions(JACKS, "sandbox").map((v) => v.label)).toEqual(["Wenn", "Ana", "Ben", "FinOps", "SecOps", "DevOps"]);
    expect(viewerOptions([...JACKS, { id: "@zed", name: "Zed", kind: "person", answeredBy: "none", tags: [] }], "sandbox").map((v) => v.id)).toContain("@zed");
    expect(viewerOptions(undefined, "sandbox")).toEqual([]);
  });
  it("offers Admin last, in local mode only", () => {
    expect(viewerOptions(JACKS, "local").at(-1)).toEqual({ id: "admin", label: "Admin" });
    expect(viewerOptions(JACKS, "sandbox").some((v) => v.id === "admin")).toBe(false);
  });
  it("keeps a stored known jack, and falls back for an unknown one or for admin in sandbox", () => {
    expect(usableViewer("@devops", JACKS, "sandbox")).toBe("@devops");
    expect(usableViewer("@evil", JACKS, "local")).toBeUndefined();
    expect(usableViewer("admin", JACKS, "sandbox")).toBeUndefined();
    expect(usableViewer("admin", JACKS, "local")).toBe("admin");
    expect(usableViewer(null, JACKS, "local")).toBeUndefined();
  });
  it("keeps the stored choice until the jacks have loaded", () => {
    expect(usableViewer("@ben", undefined, undefined)).toBe("@ben");
  });
  it("the default is the server's when it is an option, else the first person", () => {
    const o = viewerOptions(JACKS, "sandbox");
    expect(defaultViewer("@ana", o)).toBe("@ana");
    expect(defaultViewer("admin", o)).toBe("@wenn");
    expect(defaultViewer(undefined, [])).toBeUndefined();
  });
});
