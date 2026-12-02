# Design Document

## Overview

The bot is a thin Slack front end over the Exchange HTTP API. It decides nothing about access: it finds targets, places one call per Slack message, and turns each `CallResult` into a Block Kit reply. Everything that touches the outside world (Slack, `fetch`, the clock, `sleep`, the people list) is injected, so tests run with no tokens, no network and no app.

```mermaid
flowchart TD
  EV[Slack message / app_mention] --> F{bot, edit, subtype?}
  F -- yes --> IGN[ignore]
  F -- no --> DD{event_id or channel:ts seen?}
  DD -- yes --> IGN
  DD -- no --> T[normalise group mentions, find targets]
  T -- none --> IGN
  T -- some --> C{author has a jack?}
  C -- no --> EPH[ephemeral: no jack yet]
  C -- yes --> POST[POST /api/calls wait:true]
  POST -- unreachable or 5xx --> DOWN[thread reply: switchboard is down]
  POST -- results --> EACH[per result: format and post in thread]
  EACH -- PENDING --> POLL[poll GET /api/calls/:id every 2 s, 10 min]
  POLL --> UPD[chat.update same message]
```

## Architecture

### Files

| File | Responsibility |
|---|---|
| `bot/config.ts` | zod-parsed environment: `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` (required, error names the variable, never the value), `EXCHANGE_URL` (default `http://localhost:3000`) |
| `bot/people.ts` | `loadPeople(path)` reads `data/people.json` (read only) with zod; `slackUserMap(people, settings)` merges `slackUserId` with `slackUsers`, settings winning |
| `bot/targets.ts` | `normaliseGroupMentions(text)` and `findSlackTargets(text, ctx)`: wraps `findTargets` from `server/mentions.ts` with `source: "slack"` |
| `bot/dedupe.ts` | `createDedupe(now, ttlMs)`: `claim(key)` is true once per key until the TTL passes |
| `bot/exchange-client.ts` | `createExchangeClient({ url, fetch })`: `placeCall`, `getCall`, `getSettings`, `getLines`, `heartbeat`; one place that sets `x-seance-viewer: admin`; maps network errors and 5xx to `SwitchboardDown` |
| `bot/format.ts` | pure `formatResult(result, ctx) -> { text, blocks }` for every decision, plus `formatPending`, `formatNotAnswering`, `formatDown`, `formatNoJack` |
| `bot/handler.ts` | `createHandler(deps).handle(event)`: the flow in the diagram; waits for pending replies |
| `bot/heartbeat.ts` | `startHeartbeat({ client, intervalMs, setInterval, clearInterval })` returns `stop()` |
| `bot/index.ts` | the only file that imports `@slack/bolt`; builds the app, registers `message` and `app_mention`, starts Socket Mode, starts the heartbeat, handles SIGINT/SIGTERM |
| `bot/__tests__/` | unit tests and the handler test with fakes (`FakeSlack`, `FakeExchange`) |

`npm run bot` becomes `tsx bot/index.ts` (add `tsx` as a dependency; plain `node` cannot run the ESM TypeScript sources, which import without file extensions). `npm run dev:all` already starts it next to the web app.

### Injected dependencies

```ts
interface SlackLike {
  postMessage(a: { channel: string; thread_ts: string; text: string; blocks?: Block[] }): Promise<{ ts: string }>;
  update(a: { channel: string; ts: string; text: string; blocks?: Block[] }): Promise<void>;
  postEphemeral(a: { channel: string; user: string; thread_ts?: string; text: string }): Promise<void>;
}
interface HandlerDeps { slack: SlackLike; exchange: ExchangeClient; people: Person[]; now(): number; sleep(ms: number): Promise<void>; log(e: LogEvent): void; exchangeUrl: string }
```

`index.ts` adapts Bolt's `client.chat.*` to `SlackLike`. No other module imports Slack code.

## Key decisions

**Target parsing reuses `findTargets`.** `structure.md` lists `server/mentions.ts` as shared with the bot, and the Exchange runs the same function on the same text, so the bot and the Exchange cannot disagree about who is a target. The bot calls it with `source: "slack"` and `caller` set to the author's jack. To decide first whether the message has any target at all (so that an unknown author who tags nobody gets no note), it calls it once with an empty caller.

**User groups.** Slack writes a group mention as `<!subteam^S123|@handle>`. `normaliseGroupMentions` replaces it with `@handle` before parsing, and the normalised text is what goes to the Exchange (Requirement 3.8). A group whose handle matches no team tag is dropped from the text and is not a target.

**People come from `data/people.json`, read only.** The Exchange has no endpoint that returns `tags` or `slackUserId` (`GET /api/state` returns jack, name, kind and answeredBy only). The bot runs from the repo checkout, so it reads the same file the Exchange seeds from, and adds `slackUsers` from `GET /api/settings` (fetched per message, so a mapping added in Settings works at once). Assumption: the bot and the app share the checkout. If a deployment ever splits them, an Exchange endpoint for people would replace the file read; that is out of scope.

**Dedupe.** The key is the Slack `event_id`, claimed before any network call so a retry during the 25 s wait is dropped. A second key, `channel:ts`, covers the same message arriving as both `message` and `app_mention` (they have different `event_id`s). The claim has a TTL of 1 hour in memory. The Exchange also dedupes on `source:sourceRef:target`, so a bot restart that replays an `event_id` still places no second call.

**Rendering.** All text is built in `format.ts`, which takes a `CallResult` plus a small context (names, budget, exchange URL, weekday) and returns Slack `mrkdwn`. Bold is `*…*` in Slack, so `**x**` in the feature text is written as `*x*`. Every dynamic value goes through `escapeSlack` (`&`, `<`, `>`). The caller's question text is never used.

| Decision | Text | Buttons |
|---|---|---|
| `DELIVERED` | 👻 *@secops* answered *COMPLIANT* · 1.58 bits · 10.41 of 12 bits left this week (`· computed in code` after the value when `agent` is `code`) | none |
| `REPEAT`, `ALREADY_KNOWN` | 👻 *@finops* answered *NO* · no new information, 0 bits | none |
| `SEALED` | 🤐 Can neither confirm nor deny. | none, and no other field is read |
| `NO_LINE` | No line from Ana to FinOps. | Request a line; Request access if `routes.accessRequest` |
| `LINE_PENDING` | ⏳ Ana's line to FinOps is waiting for FinOps to approve it. | none |
| `NOT_ANSWERABLE` | ❔ FinOps can answer: “…” · “…” | Request access if `routes.accessRequest` |
| `REFUSED_FLOOR` | 🕯 Can't answer: any answer would pin this figure tighter than FinOps allows. | Request access if `routes.accessRequest` |
| `TOPIC_BLOCKED` | That line doesn't cover this topic. | none |
| `DEAD_LINE` | That line is dead until Monday: out of bits for this week. | none |
| `POSSESSED` | ⛓ This line is possessed: too many narrowing questions. It's been moved to quarantine. (+ floor sentence when `reasons` has `FLOOR`) | none |
| `PENDING` | 🕯 Summoning Wenn's familiar… waiting for Wenn to approve | none |
| other (`CLOSED`, `NOT_ANSWERING`, …) | the Result's `reply` | none |

Buttons are Block Kit `button` elements with a `url`, so Slack opens the link and the bot needs no interactivity handler. The request-a-line link is `exchangeUrl + routes.requestLine`; the access-request link is `routes.accessRequest` as returned, and is only used when it starts with `http://` or `https://`.

**Delivered needs the budget.** The Result has `bitsLeft` but not the line's budget. The bot reads `GET /api/lines`, finds `lineId`, and uses `budgetBits`. If that request fails, the reply drops "of {budget}" and says "{left} bits left this week" instead of failing.

**Dead line weekday.** `GET /api/lines` returns `windowStart`; the line refills at `windowStart + 7 days` (`WINDOW_DAYS` in `core/types.ts`). The weekday is formatted in the local time zone of the machine running the bot (no hard-coded zone). `formatResult` takes the weekday formatter from its context, so tests inject a fixed zone through `Intl` `timeZone` and the runtime uses the default.

**Pending calls.** `wait: true` returns after at most 25 s with `pending: true` and `202`. For every result still `PENDING`, the bot posts the summoning message, keeps its `ts`, then loops: `sleep(2000)`, `GET /api/calls/:id`, until the status changes or 10 minutes (300 polls by the injected clock) have passed, then `chat.update`. Pending replies are awaited in parallel with each other and never delay the other targets' replies, which are posted first. A failed poll is logged and retried.

**Errors.** `SwitchboardDown` (network error, timeout, any 5xx, any other unexpected status) yields one thread reply "The switchboard is down. Try again in a minute." and one log line with the error code. `UNKNOWN_CALLER` yields the no-jack note. A `NO_TARGET` response cannot normally happen (the bot checks targets first) and is treated as "ignore".

**Logging.** `log` accepts an allow-listed event: `{ event, decision?, code?, status? }`. Message text, answer values and tokens cannot be passed to it by type.

**Heartbeat.** `startHeartbeat` posts once immediately and then every 30 s; failures are logged and never thrown. It returns `stop()`, called on shutdown.

## Open item: why one small change reaches outside `bot/`

Requirement 7.12 needs to know whether a `POSSESSED` refusal came with the `FLOOR` reason. On `main`, `CallResult` has no `reasons` field; the reasons exist only on the audit ticket, which the bot must never read (Requirement 8.3). The engine's decision does carry `reasons` (`["FLOOR", "PROBE"]` or `["PROBE"]`; see `core/routing.ts`). Task 1 adds an optional `reasons` array of those two words to the stored result for `POSSESSED` calls, in `server/` only. It does not touch `core/`, and it adds no vault content: `FLOOR` and `PROBE` are labels already shown to owners in the audit log. Until that task lands, the bot treats a missing `reasons` as "no FLOOR".

## Testing

Everything is mocked: `FakeSlack` records `postMessage`, `update` and `postEphemeral`; `FakeExchange` is a scripted `fetch` that returns canned `CallResult` objects and records every request; time and `sleep` are fake. No test needs a token or the network, so CI is unchanged apart from `bot/**/*.test.ts` joining `npm test`.
