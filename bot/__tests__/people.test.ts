import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadPeople, slackUserMap } from "../people";
import { samplePeople } from "./helpers";

describe("people", () => {
  it("loads the sample data/people.json", () => {
    const people = loadPeople(path.join(process.cwd(), "data", "people.json"));
    expect(people.map((p) => p.jack)).toEqual(["@wenn", "@ana", "@ben", "@finops", "@secops", "@devops"]);
    expect(people.find((p) => p.jack === "@finops")?.tags).toContain("@finance");
  });

  it("maps slackUserId from people.json", () => {
    const map = slackUserMap(samplePeople(), { slackUsers: {} });
    expect(map.get("U0ANA")).toBe("@ana");
    expect(map.get("U0WENN")).toBe("@wenn");
  });

  it("lets a settings entry override people.json", () => {
    const map = slackUserMap(samplePeople(), { slackUsers: { U0ANA: "@ben", U0NEW: "@wenn" } });
    expect(map.get("U0ANA")).toBe("@ben");
    expect(map.get("U0NEW")).toBe("@wenn");
  });

  it("leaves an unknown ID absent and ignores a settings jack that is not a person", () => {
    const map = slackUserMap(samplePeople(), { slackUsers: { U0GHOST: "@nobody" } });
    expect(map.has("U0GHOST")).toBe(false);
    expect(map.has("U0UNKNOWN")).toBe(false);
  });
});
