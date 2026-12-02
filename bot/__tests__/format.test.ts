import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { escapeSlack, formatDown, formatNotAnswering, formatPending, formatResult, formatSealed, localWeekday, NO_JACK_TEXT, type FormatContext } from "../format";
import { samplePeople, callResult, delivered, T0 } from "./helpers";

const people = samplePeople();
const nameOf = (jack: string) => people.find((p) => p.jack === jack)?.name ?? jack;
const utcWeekday = (ms: number) => new Date(ms).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const ctx = (line?: FormatContext["line"]): FormatContext => ({ nameOf, exchangeUrl: "http://localhost:3000", line, weekday: utcWeekday });

const main = (r: { blocks: Array<{ type: string; text?: { text: string } }> }) => r.blocks[0]?.text?.text;
const buttons = (r: { blocks: Array<{ type: string; elements?: Array<{ text: { text: string }; url: string }> }> }) =>
  r.blocks.filter((b) => b.type === "actions").flatMap((b) => b.elements ?? []);

const ROUTES = { requestLine: "/lines?request=%40finops" };
const ACCESS = "https://access.example.com/new?owner=%40finops&q=is%20the%20budget%20ok";

describe("formatting for each decision", () => {
  it("DELIVERED: value, bits and bits left of the budget", () => {
    const r = formatResult(delivered(), ctx({ budgetBits: "12.00" }));
    expect(main(r)).toBe("👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 of 12 bits left this week");
    expect(r.text).toBe("👻 @secops answered COMPLIANT · 1.58 bits · 10.41 of 12 bits left this week");
    expect(buttons(r)).toEqual([]);
  });

  it("DELIVERED by code adds 'computed in code'", () => {
    const r = formatResult(delivered({ to: "@devops", value: "QUOTE_RM12K", bits: "2.32", bitsLeft: "21.67", agent: "code" }), ctx({ budgetBits: "24.00" }));
    expect(main(r)).toBe("👻 *@devops* answered *QUOTE_RM12K* · computed in code · 2.32 bits · 21.67 of 24 bits left this week");
  });

  it("DELIVERED without a known budget still shows the bits left", () => {
    expect(main(formatResult(delivered(), ctx()))).toBe("👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 bits left this week");
  });

  it("DELIVERED keeps a non-integer budget as is", () => {
    expect(main(formatResult(delivered(), ctx({ budgetBits: "12.50" })))).toContain("10.41 of 12.50 bits left");
  });

  it.each(["REPEAT", "ALREADY_KNOWN"] as const)("%s: no new information, 0 bits", (decision) => {
    const r = formatResult(callResult({ decision, status: "ANSWERED", to: "@finops", value: "NO", bits: "0.00" }), ctx());
    expect(main(r)).toBe("👻 *@finops* answered *NO* · no new information, 0 bits");
    expect(buttons(r)).toEqual([]);
  });

  it("SEALED", () => {
    const r = formatResult(callResult({ decision: "SEALED", value: "Can neither confirm nor deny." }), ctx());
    expect(main(r)).toBe("🤐 Can neither confirm nor deny.");
    expect(r.text).toBe("🤐 Can neither confirm nor deny.");
    expect(r.blocks).toHaveLength(1);
    expect(buttons(r)).toEqual([]);
  });

  it("NO_LINE: names, Request a line button", () => {
    const r = formatResult(callResult({ decision: "NO_LINE", to: "@finops", routes: ROUTES }), ctx());
    expect(main(r)).toBe("No line from Ana to FinOps.");
    expect(buttons(r)).toEqual([{ type: "button", text: { type: "plain_text", text: "Request a line" }, url: "http://localhost:3000/lines?request=%40finops" }]);
  });

  it("NO_LINE adds Request access only when the Exchange returned that route", () => {
    const r = formatResult(callResult({ decision: "NO_LINE", to: "@finops", routes: { ...ROUTES, accessRequest: ACCESS } }), ctx());
    expect(buttons(r).map((b) => [b.text.text, b.url])).toEqual([
      ["Request a line", "http://localhost:3000/lines?request=%40finops"],
      ["Request access", ACCESS],
    ]);
  });

  it("LINE_PENDING", () => {
    const r = formatResult(callResult({ decision: "LINE_PENDING", to: "@finops" }), ctx());
    expect(main(r)).toBe("⏳ Ana's line to FinOps is waiting for FinOps to approve it.");
    expect(buttons(r)).toEqual([]);
  });

  it("NOT_ANSWERABLE lists the line's questions; Request access only with a route", () => {
    const answerable = ["Is there at least {amount} left in the {category} budget this quarter?", "Is {vendor} an approved vendor?"];
    const a = formatResult(callResult({ decision: "NOT_ANSWERABLE", to: "@finops", answerable, routes: ROUTES }), ctx());
    expect(main(a)).toBe("❔ FinOps can answer: “Is there at least {amount} left in the {category} budget this quarter?” · “Is {vendor} an approved vendor?”");
    expect(buttons(a)).toEqual([]);
    const b = formatResult(callResult({ decision: "NOT_ANSWERABLE", to: "@finops", answerable, routes: { ...ROUTES, accessRequest: ACCESS } }), ctx());
    expect(buttons(b).map((x) => x.text.text)).toEqual(["Request access"]);
  });

  it("REFUSED_FLOOR; Request access only with a route", () => {
    const a = formatResult(callResult({ decision: "REFUSED_FLOOR", to: "@finops", routes: ROUTES }), ctx());
    expect(main(a)).toBe("🕯 Can't answer: any answer would pin this figure tighter than FinOps allows.");
    expect(buttons(a)).toEqual([]);
    const b = formatResult(callResult({ decision: "REFUSED_FLOOR", to: "@finops", routes: { ...ROUTES, accessRequest: ACCESS } }), ctx());
    expect(buttons(b).map((x) => [x.text.text, x.url])).toEqual([["Request access", ACCESS]]);
  });

  it("ignores an access route that is not http(s)", () => {
    const r = formatResult(callResult({ decision: "REFUSED_FLOOR", to: "@finops", routes: { ...ROUTES, accessRequest: "javascript:alert(1)" } }), ctx());
    expect(buttons(r)).toEqual([]);
  });

  it("TOPIC_BLOCKED", () => {
    const r = formatResult(callResult({ decision: "TOPIC_BLOCKED" }), ctx());
    expect(main(r)).toBe("That line doesn't cover this topic.");
    expect(buttons(r)).toEqual([]);
  });

  it("DEAD_LINE names the weekday the window ends (window start + 7 days)", () => {
    // 2026-12-02 is a Wednesday, so the line refills on Wednesday 2026-12-09.
    expect(main(formatResult(callResult({ decision: "DEAD_LINE" }), ctx({ windowStart: T0 })))).toBe("That line is dead until Wednesday: out of bits for this week.");
    expect(main(formatResult(callResult({ decision: "DEAD_LINE" }), ctx({ windowStart: T0 + 86_400_000 })))).toBe("That line is dead until Thursday: out of bits for this week.");
    expect(main(formatResult(callResult({ decision: "DEAD_LINE" }), ctx()))).toBe("That line is dead until next week: out of bits for this week.");
  });

  it("DEAD_LINE uses the machine's local time zone, with no zone hard-coded", () => {
    const withDefault: FormatContext = { nameOf, exchangeUrl: "http://localhost:3000", line: { windowStart: T0 } };
    const expected = new Date(T0 + 7 * 86_400_000).toLocaleDateString("en-US", { weekday: "long" });
    expect(main(formatResult(callResult({ decision: "DEAD_LINE" }), withDefault))).toBe(`That line is dead until ${expected}: out of bits for this week.`);
    expect(localWeekday(T0)).toBe(new Date(T0).toLocaleDateString("en-US", { weekday: "long" }));
    const source = fs.readFileSync(path.join(process.cwd(), "bot", "format.ts"), "utf8");
    expect(source).not.toMatch(/timeZone/);
    expect(source).not.toMatch(/UTC/);
  });

  it("POSSESSED, with and without the FLOOR reason", () => {
    const base = "⛓ This line is possessed: too many narrowing questions. It's been moved to quarantine.";
    expect(main(formatResult(callResult({ decision: "POSSESSED", to: "@finops" }), ctx()))).toBe(base);
    expect(main(formatResult(callResult({ decision: "POSSESSED", to: "@finops", reasons: ["PROBE"] }), ctx()))).toBe(base);
    expect(main(formatResult(callResult({ decision: "POSSESSED", to: "@finops", reasons: ["FLOOR", "PROBE"] }), ctx()))).toBe(
      `${base} Any answer would also have pinned the figure tighter than FinOps allows.`,
    );
    expect(buttons(formatResult(callResult({ decision: "POSSESSED", reasons: ["FLOOR"] }), ctx()))).toEqual([]);
  });

  it.each(["CLOSED", "NOT_ANSWERING", "REJECTED_VALUE", "DUPLICATE", "SOMETHING_NEW"] as const)("%s uses the Exchange's own reply", (decision) => {
    const r = formatResult(callResult({ decision: decision as never, reply: "Your line to @finops is closed." }), ctx());
    expect(main(r)).toBe("Your line to @finops is closed.");
    expect(buttons(r)).toEqual([]);
  });

  it("pending, not answering, switchboard down and no-jack texts", () => {
    expect(main(formatPending("Wenn"))).toBe("🕯 Summoning Wenn's familiar… waiting for Wenn to approve");
    expect(main(formatNotAnswering("Wenn"))).toBe("Wenn's familiar isn't answering");
    expect(main(formatDown())).toBe("The switchboard is down. Try again in a minute.");
    expect(NO_JACK_TEXT).toBe("You don't have a jack yet. Ask an admin to add you in Séance settings.");
  });

  it("every reply has Block Kit blocks and a plain-text fallback", () => {
    for (const r of [formatResult(delivered(), ctx()), formatSealed(), formatPending("Wenn"), formatDown()]) {
      expect(r.text.length).toBeGreaterThan(0);
      expect(r.blocks[0]).toMatchObject({ type: "section", text: { type: "mrkdwn" } });
      expect(r.text).not.toContain("*");
    }
  });
});

describe("sealed reply", () => {
  it("is byte-identical for every sealed question", () => {
    const expected = JSON.stringify(formatSealed());
    const questions = ["@secops are we planning layoffs?", "@finops is there an investigation into Ben?", "is anyone being retrenched", "x".repeat(500), "<@U1> & <b>", ""];
    const strays: Array<Partial<ReturnType<typeof callResult>>> = [
      {},
      { value: "Can neither confirm nor deny.", bits: "0.00" },
      { value: "YES", bits: "1.00", bitsLeft: "3.00", lineId: "line-ana-finops", agent: "code" },
      { routes: { requestLine: "/lines?request=%40hr", accessRequest: "https://access.example.com/x" }, answerable: ["Is anything pending?"] },
      { reasons: ["FLOOR", "PROBE"], reply: "something else", topic: "hr", status: "ANSWERED" },
    ];
    let n = 0;
    for (const from of ["@ana", "@ben", "@wenn"]) {
      for (const to of ["@secops", "@finops", "@devops", "@wenn"]) {
        for (const text of questions) {
          for (const stray of strays) {
            const out = formatResult(callResult({ decision: "SEALED", from, to, text, id: `c${n++}`, ...stray }), { ...ctx({ budgetBits: "99.00", windowStart: n }), line: { budgetBits: "99.00", windowStart: n } });
            expect(JSON.stringify(out)).toBe(expected);
          }
        }
      }
    }
    expect(n).toBe(3 * 4 * questions.length * strays.length);
    expect(expected).toBe(JSON.stringify({ text: "🤐 Can neither confirm nor deny.", blocks: [{ type: "section", text: { type: "mrkdwn", text: "🤐 Can neither confirm nor deny." } }] }));
  });
});

describe("what a reply may contain", () => {
  it("escapes &, < and > in every value", () => {
    expect(escapeSlack("a & b <c> d")).toBe("a &amp; b &lt;c&gt; d");
    const r = formatResult(delivered({ value: "<!channel> & co" }), ctx());
    expect(main(r)).toContain("*&lt;!channel&gt; &amp; co*");
    const q = formatResult(callResult({ decision: "NOT_ANSWERABLE", to: "@finops", answerable: ["Is <@U1> ok?"] }), ctx());
    expect(main(q)).toContain("Is &lt;@U1&gt; ok?");
  });

  it("never contains the caller's question text", () => {
    const text = "@secops UNIQUE-QUESTION-TEXT-12345 is the vendor Acme approved?";
    const results = [
      delivered({ text }),
      callResult({ decision: "NO_LINE", text, routes: ROUTES }),
      callResult({ decision: "NOT_ANSWERABLE", text, answerable: ["Is {vendor} an approved vendor?"] }),
      callResult({ decision: "REFUSED_FLOOR", text }),
      callResult({ decision: "POSSESSED", text }),
      callResult({ decision: "SEALED", text }),
    ];
    for (const r of results) expect(JSON.stringify(formatResult(r, ctx({ budgetBits: "12.00" })))).not.toContain("UNIQUE-QUESTION-TEXT");
  });

  it("shows names and jacks, never a Slack user ID, evidence or ticket fields", () => {
    const r = formatResult(callResult({ decision: "NO_LINE", to: "@finops", routes: ROUTES, ...({ evidence: [{ file: "budget.csv", locator: "row 3", hash: "abc" }] } as object) }), ctx());
    const all = JSON.stringify(r);
    for (const bad of ["budget.csv", "row 3", "abc", "U0ANA"]) expect(all).not.toContain(bad);
  });
});
