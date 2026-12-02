import { describe, expect, it } from "vitest";
import { findSlackTargets, normaliseGroupMentions } from "../targets";
import { samplePeople } from "./helpers";

const people = samplePeople();
const find = (text: string, caller = "@ana", slackUsers: Record<string, string> = {}) => findSlackTargets(text, { people, slackUsers, caller });

describe("target parsing", () => {
  describe("user mentions", () => {
    it("maps a Slack user mention of a person with a jack", () => {
      expect(find("<@U0WENN> is the release on track?").targets).toEqual(["@wenn"]);
    });
    it("accepts the <@U…|name> form", () => {
      expect(find("<@U0WENN|wenn> are we late?").targets).toEqual(["@wenn"]);
    });
    it("uses slackUsers from the settings, which win over people.json", () => {
      expect(find("<@U0NEW> hi", "@ana", { U0NEW: "@wenn" }).targets).toEqual(["@wenn"]);
      expect(find("<@U0WENN> hi", "@ana", { U0WENN: "@ben" }).targets).toEqual(["@ben"]);
    });
    it("ignores a user with no jack", () => {
      expect(find("<@U0STRANGER> hello").targets).toEqual([]);
    });
    it("never targets the caller", () => {
      expect(find("<@U0ANA> note to self", "@ana").targets).toEqual([]);
    });
  });

  describe("plain-text team tags", () => {
    it("finds @finops and @secops", () => {
      expect(find("@finops is the tools budget above RM50k?").targets).toEqual(["@finops"]);
      expect(find("@secops are we compliant in the EU?").targets).toEqual(["@secops"]);
    });
    it("accepts the other tags in people.json, in any case", () => {
      expect(find("@Finance can we afford it?").targets).toEqual(["@finops"]);
      expect(find("@security quick check").targets).toEqual(["@secops"]);
      expect(find("@infra how much for 200 users?").targets).toEqual(["@devops"]);
    });
    it("ignores an unknown @word and plain people names", () => {
      expect(find("@everyone and @wenn please look").targets).toEqual([]);
    });
    it("does not match inside an email address", () => {
      expect(find("mail a@finops.example.com").targets).toEqual([]);
    });
  });

  describe("user-group mentions", () => {
    it("treats a group whose handle matches a team tag as that team", () => {
      expect(find("<!subteam^S0FIN|@finops> any budget left?").targets).toEqual(["@finops"]);
    });
    it("drops a group that matches no team", () => {
      expect(find("<!subteam^S0XYZ|@designers> thoughts?").targets).toEqual([]);
    });
    it("rewrites the text so the Exchange finds the same targets", () => {
      expect(normaliseGroupMentions("hi <!subteam^S0FIN|@finops> and <!subteam^S0SEC|security>")).toBe("hi @finops and @security");
      expect(find("hi <!subteam^S0FIN|@finops>").text).toBe("hi @finops");
      expect(normaliseGroupMentions("x <!subteam^S0NONE> y")).toBe("x   y");
    });
  });

  describe("several targets", () => {
    it("lists each target once, in order of first mention", () => {
      expect(find("@secops and <@U0WENN> and @finops, then @secops again").targets).toEqual(["@secops", "@wenn", "@finops"]);
    });
    it("orders by position in the text, mixing mentions, tags and groups", () => {
      expect(find("<!subteam^S0DEV|@devops> then <@U0BEN> then @finops", "@ana").targets).toEqual(["@devops", "@ben", "@finops"]);
    });
  });

  describe("no targets", () => {
    it.each(["", "good morning team", "lunch at 12?", "email me at ana@example.com"])("finds none in %j", (t) => {
      expect(find(t).targets).toEqual([]);
    });
  });
});
