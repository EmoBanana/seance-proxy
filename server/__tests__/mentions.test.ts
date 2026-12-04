import { describe, expect, it } from "vitest";
import { findTargets, knownTargets, stripMentions } from "../mentions";
import type { CallSource, Person } from "../types";

const people: Person[] = [
  { jack: "@wenn", name: "Wenn", kind: "person", answeredBy: "familiar", slackUserId: "U111" },
  { jack: "@ana", name: "Ana", kind: "person", answeredBy: "none", slackUserId: "U222" },
  { jack: "@ben", name: "Ben", kind: "person", answeredBy: "none" },
  { jack: "@finops", name: "FinOps", kind: "team", answeredBy: "vault", tags: ["@finops", "@finance"] },
  { jack: "@secops", name: "SecOps", kind: "team", answeredBy: "vault", tags: ["@secops", "@security"] },
];
const ctx = (source: CallSource, caller = "@ana", slackUsers: Record<string, string> = {}) => ({ people, settings: { slackUsers }, source, caller });

describe("findTargets", () => {
  it("maps a Slack user mention through people.json", () => {
    expect(findTargets("<@U111> is the release on track?", ctx("slack")).targets).toEqual(["@wenn"]);
  });
  it("maps a Slack mention with a display name", () => {
    expect(findTargets("<@U111|wenn> hi", ctx("slack")).targets).toEqual(["@wenn"]);
  });
  it("maps a Slack mention through settings", () => {
    expect(findTargets("<@U999> hi", ctx("slack", "@ana", { U999: "@ben" })).targets).toEqual(["@ben"]);
  });
  it("ignores an unknown Slack user", () => {
    expect(findTargets("<@U404> hi", ctx("slack")).targets).toEqual([]);
  });
  it("maps team tags and aliases, case-insensitively, in both modes", () => {
    for (const source of ["slack", "web", "mcp"] as const) {
      expect(findTargets("@FinOps and @security are asked", ctx(source)).targets).toEqual(["@finops", "@secops"]);
      expect(findTargets("@finance?", ctx(source)).targets).toEqual(["@finops"]);
    }
  });
  it("maps plain @name for people from the web and MCP, not Slack", () => {
    expect(findTargets("@ben are you there?", ctx("web")).targets).toEqual(["@ben"]);
    expect(findTargets("@ben are you there?", ctx("mcp")).targets).toEqual(["@ben"]);
    expect(findTargets("@Wenn status?", ctx("mcp")).targets).toEqual(["@wenn"]);
    expect(findTargets("@Wenn status?", ctx("web")).targets).toEqual(["@wenn"]);
    expect(findTargets("@ben are you there?", ctx("slack")).targets).toEqual([]);
  });
  it("creates one target per mention in order, without duplicates", () => {
    expect(findTargets("@secops and <@U111> then @secops again, also @finops", ctx("web")).targets).toEqual(["@secops", "@wenn", "@finops"]);
  });
  it("never targets the caller", () => {
    expect(findTargets("@ana @finops", ctx("web")).targets).toEqual(["@finops"]);
  });
  it("ignores email addresses and unknown tags", () => {
    expect(findTargets("mail ben@example.com or @nobody", ctx("web")).targets).toEqual([]);
  });
  it("finds nothing in plain text", () => {
    expect(findTargets("is the release on track?", ctx("web")).targets).toEqual([]);
  });
});

describe("helpers", () => {
  it("lists what a caller could tag", () => {
    expect(knownTargets({ people, source: "web", caller: "@ana" })).toEqual(["@wenn", "@ben", "@finops", "@secops"]);
    expect(knownTargets({ people, source: "slack", caller: "@ana" })).toEqual(["@finops", "@secops"]);
    expect(knownTargets({ people, source: "mcp", caller: "@ana" })).toEqual(["@wenn", "@ben", "@finops", "@secops"]);
  });
  it("strips mentions from the question", () => {
    expect(stripMentions("<@U111> @finops   is tools above RM50k?")).toBe("is tools above RM50k?");
  });
});
