import { describe, expect, it } from "vitest";
import { createExchangeClient } from "../exchange-client";
import { createHandler, POLL_EVERY_MS, POLL_FOR_MS, type SlackEvent } from "../handler";
import { callResult, delivered, fakeClock, fakeFetch, FakeSlack, lineView, logSink, samplePeople, T0, type FakeReply, type FakeRequest } from "./helpers";

const QUESTION = "@secops is our EU region compliant?";
const DOWN = "The switchboard is down. Try again in a minute.";

interface Script {
  place?: (req: FakeRequest) => FakeReply | Promise<FakeReply>;
  poll?: (req: FakeRequest, n: number) => FakeReply;
  lines?: unknown[];
  linesDown?: boolean;
  slackUsers?: Record<string, string>;
}

function setup(script: Script = {}) {
  const slack = new FakeSlack();
  const clock = fakeClock();
  const sink = logSink();
  const sleeps: number[] = [];
  let polls = 0;
  const f = fakeFetch((req) => {
    if (req.method === "POST" && req.path === "/api/calls") return (script.place ?? (() => ({ status: 200, body: { results: [delivered()] } })))(req);
    if (req.path.startsWith("/api/calls/")) return (script.poll ?? (() => ({ status: 200, body: { result: delivered() } })))(req, ++polls);
    if (req.path === "/api/settings") return { status: 200, body: { slackUsers: script.slackUsers ?? {} } };
    if (req.path === "/api/lines" && script.linesDown) return { status: 500, body: { error: "INTERNAL" } };
    if (req.path === "/api/lines") return { status: 200, body: { lines: script.lines ?? [lineView()] } };
    return { status: 404, body: { error: "NOT_FOUND" } };
  });
  const handler = createHandler({
    slack,
    exchange: createExchangeClient({ url: "http://exchange.test", fetch: f.fetch }),
    people: samplePeople(),
    exchangeUrl: "http://exchange.test",
    now: clock.now,
    sleep: async (ms) => {
      sleeps.push(ms);
      await clock.sleep(ms);
    },
    log: sink.log,
    weekday: (ms) => new Date(ms).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
  });
  const placed = () => f.requests.filter((r) => r.method === "POST" && r.path === "/api/calls");
  return { slack, clock, sink, sleeps, handler, requests: f.requests, placed, polls: () => polls };
}

const event = (over: Partial<SlackEvent> = {}): SlackEvent => ({ type: "message", event_id: "Ev1", channel: "C1", user: "U0ANA", text: QUESTION, ts: "1700000000.000100", ...over });
const text0 = (m: { blocks?: Array<{ type: string; text?: { text: string } }> }) => m.blocks?.[0]?.text?.text;

describe("handler: placing the call", () => {
  it("sends the documented body and replies in the thread of the message", async () => {
    const t = setup();
    await t.handler.handle(event());
    expect(t.placed()).toHaveLength(1);
    expect(t.placed()[0]?.body).toEqual({ callerJack: "@ana", text: QUESTION, source: "slack", sourceRef: "Ev1", wait: true });
    expect(t.placed()[0]?.headers["x-seance-viewer"]).toBe("admin");
    expect(t.slack.posts).toHaveLength(1);
    expect(t.slack.posts[0]).toMatchObject({ channel: "C1", thread_ts: "1700000000.000100" });
    expect(text0(t.slack.posts[0]!)).toBe("👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 of 12 bits left this week");
  });

  it("replies in the existing thread when the message is inside one", async () => {
    const t = setup();
    await t.handler.handle(event({ thread_ts: "1699999999.000001" }));
    expect(t.slack.posts[0]?.thread_ts).toBe("1699999999.000001");
  });

  it("replaces a user-group mention with its @handle before sending", async () => {
    const t = setup();
    await t.handler.handle(event({ text: "<!subteam^S0SEC|@secops> are we compliant?" }));
    expect((t.placed()[0]?.body as { text: string }).text).toBe("@secops are we compliant?");
  });

  it("maps the author through the settings' slackUsers too", async () => {
    const t = setup({ slackUsers: { U0NEW: "@ben" } });
    await t.handler.handle(event({ user: "U0NEW" }));
    expect((t.placed()[0]?.body as { callerJack: string }).callerJack).toBe("@ben");
  });
});

describe("handler: dedupe", () => {
  it("places the call once when the same event_id is delivered twice", async () => {
    const t = setup();
    await t.handler.handle(event());
    await t.handler.handle(event());
    await t.handler.handle(event());
    expect(t.placed()).toHaveLength(1);
    expect(t.slack.posts).toHaveLength(1);
  });

  it("handles one message once when it arrives as message and as app_mention", async () => {
    const t = setup();
    await t.handler.handle(event({ type: "message", event_id: "Ev1" }));
    await t.handler.handle(event({ type: "app_mention", event_id: "Ev2" }));
    expect(t.placed()).toHaveLength(1);
    expect(t.slack.posts).toHaveLength(1);
  });

  it("ignores a retry that arrives while the first delivery is still being processed", async () => {
    let release!: (r: FakeReply) => void;
    const gate = new Promise<FakeReply>((r) => (release = r));
    const t = setup({ place: () => gate });
    const first = t.handler.handle(event());
    await new Promise((r) => setTimeout(r, 5));
    await t.handler.handle(event());
    release({ status: 200, body: { results: [delivered()] } });
    await first;
    expect(t.placed()).toHaveLength(1);
    expect(t.slack.posts).toHaveLength(1);
  });

  it("handles two different messages separately", async () => {
    const t = setup();
    await t.handler.handle(event({ event_id: "Ev1", ts: "1.1" }));
    await t.handler.handle(event({ event_id: "Ev2", ts: "1.2" }));
    expect(t.placed()).toHaveLength(2);
  });
});

describe("handler: thread replies", () => {
  it("sends one request and posts one reply per target, in result order, in the same thread", async () => {
    const t = setup({
      place: () => ({
        status: 200,
        body: {
          results: [
            delivered(),
            callResult({ decision: "NO_LINE", to: "@finops", routes: { requestLine: "/lines?request=%40finops" } }),
            callResult({ decision: "SEALED", to: "@devops" }),
          ],
        },
      }),
    });
    await t.handler.handle(event({ text: "@secops @finops @devops quick question" }));
    expect(t.placed()).toHaveLength(1);
    expect(t.slack.posts.map(text0)).toEqual([
      "👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 of 12 bits left this week",
      "No line from Ana to FinOps.",
      "🤐 Can neither confirm nor deny.",
    ]);
    expect(new Set(t.slack.posts.map((p) => p.thread_ts))).toEqual(new Set(["1700000000.000100"]));
    expect(t.slack.updates).toHaveLength(0);
  });

  it("posts the other replies while a familiar is still pending, then edits the pending one", async () => {
    const t = setup({
      place: () => ({ status: 202, body: { pending: true, results: [callResult({ decision: "CONNECT", status: "PENDING", to: "@wenn" }), delivered()] } }),
      poll: (_r, n) => ({ status: 200, body: { result: n < 3 ? callResult({ decision: "CONNECT", status: "PENDING", to: "@wenn" }) : delivered({ to: "@wenn", value: "ON_TRACK" }) } }),
    });
    let postsWhileWaiting = -1;
    const original = t.slack.update.bind(t.slack);
    t.slack.update = async (a) => {
      postsWhileWaiting = t.slack.posts.length;
      await original(a);
    };
    await t.handler.handle(event({ text: "<@U0WENN> and @secops, status?" }));
    expect(postsWhileWaiting).toBe(2);
    expect(t.slack.posts.map(text0)).toEqual(["🕯 Summoning Wenn's familiar… waiting for Wenn to approve", "👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 of 12 bits left this week"]);
    expect(t.slack.updates).toHaveLength(1);
    expect(t.slack.updates[0]?.ts).toBe(t.slack.posts[0]?.ts);
  });
});

describe("handler: familiar answers", () => {
  const pending = (): FakeReply => ({ status: 202, body: { pending: true, results: [callResult({ decision: "CONNECT", status: "PENDING", to: "@wenn", id: "call-w", lineId: "line-ana-wenn" })] } });
  const wennLines = [lineView({ id: "line-ana-wenn", to: "@wenn", budgetBits: "12.00" })];

  it("posts the summoning message once, polls every 2 s, then edits the same message", async () => {
    const t = setup({
      place: pending,
      lines: wennLines,
      poll: (req, n) => ({ status: 200, body: { result: n < 3 ? callResult({ decision: "CONNECT", status: "PENDING", to: "@wenn", id: "call-w" }) : delivered({ id: "call-w", to: "@wenn", value: "ON_TRACK", lineId: "line-ana-wenn", bitsLeft: "10.41" }) } }),
    });
    await t.handler.handle(event({ text: "<@U0WENN> is the release on track?" }));
    expect(t.slack.posts).toHaveLength(1);
    expect(text0(t.slack.posts[0]!)).toBe("🕯 Summoning Wenn's familiar… waiting for Wenn to approve");
    expect(t.sleeps).toEqual([POLL_EVERY_MS, POLL_EVERY_MS, POLL_EVERY_MS]);
    expect(t.requests.filter((r) => r.path === "/api/calls/call-w")).toHaveLength(3);
    expect(t.slack.updates).toHaveLength(1);
    expect(t.slack.updates[0]).toMatchObject({ channel: "C1", ts: t.slack.posts[0]?.ts });
    expect(text0(t.slack.updates[0]!)).toBe("👻 *@wenn* answered *ON_TRACK* · 1.58 bits · 10.41 of 12 bits left this week");
    expect(t.slack.posts).toHaveLength(1);
  });

  it("edits a refusal into the same message too", async () => {
    const t = setup({ place: pending, poll: () => ({ status: 200, body: { result: callResult({ decision: "NOT_ANSWERING", status: "REFUSED", to: "@wenn", reply: "@wenn did not answer." }) } }) });
    await t.handler.handle(event({ text: "<@U0WENN> status?" }));
    expect(text0(t.slack.updates[0]!)).toBe("@wenn did not answer.");
    expect(t.slack.posts).toHaveLength(1);
  });

  it("gives up after 10 minutes and edits the same message", async () => {
    const t = setup({ place: pending, poll: () => ({ status: 200, body: { result: callResult({ decision: "CONNECT", status: "PENDING", to: "@wenn", id: "call-w" }) } }) });
    await t.handler.handle(event({ text: "<@U0WENN> status?" }));
    expect(t.slack.posts).toHaveLength(1);
    expect(t.slack.updates).toHaveLength(1);
    expect(t.slack.updates[0]?.ts).toBe(t.slack.posts[0]?.ts);
    expect(text0(t.slack.updates[0]!)).toBe("Wenn's familiar isn't answering");
    expect(t.clock.now() - T0).toBe(POLL_FOR_MS);
    expect(t.polls()).toBe(POLL_FOR_MS / POLL_EVERY_MS);
  });

  it("retries a failed poll", async () => {
    const t = setup({
      place: pending,
      lines: wennLines,
      poll: (_r, n) => (n === 1 ? { status: 500, body: { error: "INTERNAL" } } : { status: 200, body: { result: delivered({ id: "call-w", to: "@wenn", value: "AT_RISK", lineId: "line-ana-wenn" }) } }),
    });
    await t.handler.handle(event({ text: "<@U0WENN> status?" }));
    expect(t.sink.events).toContainEqual({ event: "poll_error", code: "INTERNAL" });
    expect(text0(t.slack.updates[0]!)).toContain("*AT_RISK*");
  });
});

describe("handler: what it ignores", () => {
  it.each([
    ["a bot message", { bot_id: "B1" }],
    ["an edit", { subtype: "message_changed" }],
    ["another subtype", { subtype: "channel_join" }],
    ["a message with no author", { user: undefined }],
    ["a message with no text", { text: undefined }],
    ["a message with no target", { text: "lunch at 12?" }],
    ["a message with an unknown @tag", { text: "@everyone lunch at 12?" }],
    ["a message that only mentions the caller", { text: "note to self <@U0ANA>" }],
  ] as Array<[string, Partial<SlackEvent>]>)("%s posts nothing and places no call", async (_n, over) => {
    const t = setup();
    await t.handler.handle(event(over));
    expect(t.placed()).toHaveLength(0);
    expect(t.slack.posts).toHaveLength(0);
    expect(t.slack.ephemerals).toHaveLength(0);
  });
});

describe("handler: unknown caller", () => {
  it("sends an ephemeral note and places no call", async () => {
    const t = setup();
    await t.handler.handle(event({ user: "U0STRANGER" }));
    expect(t.placed()).toHaveLength(0);
    expect(t.slack.posts).toHaveLength(0);
    expect(t.slack.ephemerals).toEqual([{ channel: "C1", user: "U0STRANGER", thread_ts: "1700000000.000100", text: "You don't have a jack yet. Ask an admin to add you in Séance settings." }]);
  });

  it("says nothing to an unknown author who tags nobody", async () => {
    const t = setup();
    await t.handler.handle(event({ user: "U0STRANGER", text: "lunch? @everyone" }));
    expect(t.slack.ephemerals).toHaveLength(0);
    expect(t.placed()).toHaveLength(0);
  });

  it("sends the same note when the Exchange answers UNKNOWN_CALLER", async () => {
    const t = setup({ place: () => ({ status: 400, body: { error: "UNKNOWN_CALLER" } }) });
    await t.handler.handle(event());
    expect(t.slack.posts).toHaveLength(0);
    expect(t.slack.ephemerals).toHaveLength(1);
    expect(t.slack.ephemerals[0]?.text).toBe("You don't have a jack yet. Ask an admin to add you in Séance settings.");
  });
});

describe("handler: the app is down", () => {
  it.each([
    ["unreachable", new TypeError("fetch failed"), "NETWORK"],
    ["a server error", { status: 500, body: { error: "INTERNAL" } }, "INTERNAL"],
    ["a gateway error", { status: 502, body: {} }, "HTTP_502"],
  ] as Array<[string, FakeReply, string]>)("replies once in the thread when the app is %s, and logs the code", async (_n, reply, code) => {
    const t = setup({ place: () => reply });
    await t.handler.handle(event());
    expect(t.slack.posts).toHaveLength(1);
    expect(t.slack.posts[0]?.text).toBe(DOWN);
    expect(t.slack.posts[0]?.thread_ts).toBe("1700000000.000100");
    expect(t.sink.events).toEqual([{ event: "switchboard_down", code }]);
  });

  it("replies once even when the message tags several targets", async () => {
    const t = setup({ place: () => new TypeError("fetch failed") });
    await t.handler.handle(event({ text: "@secops @finops @devops hi" }));
    expect(t.slack.posts).toHaveLength(1);
  });
});

describe("handler: sealed and logging", () => {
  it("replies with the sealed text, no button, and logs the decision only", async () => {
    const question = "@secops are there layoffs planned? SECRET-TEXT-777";
    const t = setup({ place: () => ({ status: 200, body: { results: [callResult({ decision: "SEALED", value: "Can neither confirm nor deny.", routes: { requestLine: "/lines?request=%40hr" } })] } }) });
    await t.handler.handle(event({ text: question }));
    expect(t.slack.posts).toHaveLength(1);
    expect(t.slack.posts[0]?.text).toBe("🤐 Can neither confirm nor deny.");
    expect(t.slack.posts[0]?.blocks).toHaveLength(1);
    expect(t.sink.events).toEqual([{ event: "reply", decision: "SEALED" }]);
    expect(JSON.stringify(t.sink.events)).not.toContain("SECRET-TEXT");
  });

  it("never logs message text, answer values or tokens", async () => {
    const t = setup({ place: () => ({ status: 200, body: { results: [delivered({ value: "VALUE-XYZ" })] } }) });
    await t.handler.handle(event({ text: "@secops UNIQUE-QUESTION-TEXT?" }));
    const logged = JSON.stringify(t.sink.events);
    expect(logged).not.toContain("UNIQUE-QUESTION-TEXT");
    expect(logged).not.toContain("VALUE-XYZ");
    expect(logged).not.toMatch(/xox[bp]-|xapp-/);
  });

  it("still replies when the lines request fails, without the budget", async () => {
    const t = setup({ linesDown: true });
    await t.handler.handle(event());
    expect(text0(t.slack.posts[0]!)).toBe("👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 bits left this week");
    expect(t.sink.events).toContainEqual({ event: "lines_unavailable", code: "INTERNAL" });
  });

  it("names the weekday for a dead line from the line's window", async () => {
    const t = setup({
      place: () => ({ status: 200, body: { results: [callResult({ decision: "DEAD_LINE", lineId: "line-ana-secops" })] } }),
      lines: [lineView({ windowStart: T0 })],
    });
    await t.handler.handle(event());
    expect(text0(t.slack.posts[0]!)).toBe("That line is dead until Wednesday: out of bits for this week.");
  });
});
