# Implementation Plan

Every task, including every test task, is required (none is marked optional). Tasks 11 to 13 come from the Tests section of `prompts/spec-3-slack-bot.md`. Slack and the Exchange are always mocked in tests, so no tokens are needed. Never commit secrets or `.env`. Do not modify `core/`, `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`. `npm run typecheck`, `npm test` and `npm run test:leak` must keep passing (CI runs all three with no secrets).

## 1. Setup

- [x] 1. Dependencies, scripts and the one server addition
  - Add `@slack/bolt` and `tsx` as dependencies and update `package-lock.json` so `npm ci` works in CI
  - Change the `bot` script to `tsx bot/index.ts`; add `bot/**/*.test.ts` to `include` in `vitest.config.ts`
  - Add `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN` and `EXCHANGE_URL` to `.env.example` only if missing, with placeholder values
  - In `server/` only: add an optional `reasons` (`"FLOOR" | "PROBE"` list) to `CallResult` and fill it for `POSSESSED` calls from the engine's decision; no other ticket field; update the existing exchange test for the new field
  - Confirm `npm run test:leak` still passes (the bot must not enter the Next.js bundle)
  - _Requirements: 1.2, 1.8, 8.4, 11.3, 11.5, 11.6_

- [x] 2. Shared test helpers
  - `bot/__tests__/helpers.ts`: `FakeSlack` (records `postMessage`, `update`, `postEphemeral`, returns increasing `ts`), `FakeExchange` (scripted responses per path, records every request with headers and body), fake clock and `sleep`, the sample people list from `data/people.json` with a Slack ID added for `@ana`, `@ben` and `@wenn`, and `callResult()` builders per decision
  - _Requirements: 11.1, 11.2_

## 2. Configuration and people

- [x] 3. `bot/config.ts`
  - zod schema; a missing or empty `SLACK_BOT_TOKEN` or `SLACK_APP_TOKEN` throws an error that names the variable and never prints a value; `EXCHANGE_URL` defaults to `http://localhost:3000`, trailing slash removed
  - Unit tests: each token missing or empty is named in the error; both present passes; the error text holds no token value; default URL
  - _Requirements: 1.3, 1.4, 1.5, 1.7_

- [x] 4. `bot/people.ts`
  - `loadPeople(path)` reads `data/people.json` read-only with zod; `slackUserMap(people, settings)` merges `slackUserId` and `slackUsers`, settings winning
  - Unit tests: the sample file loads; a settings entry overrides `people.json`; an unknown ID is absent
  - _Requirements: 3.7, 4.1_

## 3. Targets and deduplication

- [x] 5. `bot/targets.ts`
  - `normaliseGroupMentions(text)` turns `<!subteam^S123|@handle>` into `@handle`
  - `findSlackTargets(text, ctx)` wraps `findTargets` (`source: "slack"`), accepts every team `tags` and jack in `people.json`, excludes the caller, keeps first-mention order
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8_

- [x] 6. `bot/dedupe.ts`
  - `claim(key)` is true once per key until the TTL passes; event and `channel:ts` keys
  - Unit tests: second claim is false; claim is true again after the TTL; different keys are independent
  - _Requirements: 2.6, 5.2, 5.3_

## 4. Exchange client and formatting

- [x] 7. `bot/exchange-client.ts`
  - `placeCall`, `getCall`, `getSettings`, `getLines`, `heartbeat` over an injected `fetch`; every request carries `x-seance-viewer: admin`; zod-parse every response; network errors, timeouts and 5xx become `SwitchboardDown`; `UNKNOWN_CALLER` is a typed error; never requests `/api/audit`
  - Unit tests: request shape for `placeCall` (`callerJack`, `text`, `source: "slack"`, `sourceRef`, `wait: true`); 202 `pending` results are returned; a network error and a 500 both become `SwitchboardDown`; no request path contains `/api/audit`
  - _Requirements: 5.1, 5.5, 5.6, 5.7, 5.8, 8.3_

- [ ] 8. `bot/format.ts`
  - `formatResult`, `formatPending`, `formatNotAnswering`, `formatDown`, `formatNoJack` as in the design table; `escapeSlack`; url buttons for Request a line and Request access; `SEALED` reads no field except `decision`
  - Weekday for `DEAD_LINE` from `windowStart + 7 days` in the machine's local time zone (no hard-coded zone; tests pass a zone explicitly); `bitsLeft` without the budget when the line is unknown
  - _Requirements: 6.4, 6.5, 6.6, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, 7.15, 7.16, 8.1, 8.2, 8.5_

## 5. Handler and process

- [ ] 9. `bot/handler.ts`
  - Flow from the design diagram: ignore bots, edits and subtypes; claim `event_id` and `channel:ts`; normalise and find targets; unknown author gets the ephemeral note; one `placeCall`; one thread reply per result in order; pending results post the summoning message, then poll every 2 s for up to 10 minutes and `chat.update` the same message; `SwitchboardDown` gives one thread reply and one log line
  - Allow-listed logging only (no text, values or tokens)
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8, 6.1, 6.2, 6.3, 7.1, 8.6, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

- [ ] 10. `bot/heartbeat.ts` and `bot/index.ts`
  - `startHeartbeat` posts at once and every 30 s, logs failures, returns `stop()`
  - `index.ts` loads config (fails before connecting), is the only file importing `@slack/bolt`, registers `message` and `app_mention`, runs in Socket Mode, starts the heartbeat after connecting, stops it on SIGINT and SIGTERM
  - Unit tests with fake timers: first beat is immediate; one beat per 30 s; a failing beat does not stop the next; `stop()` ends the timer
  - _Requirements: 1.1, 1.3, 1.4, 1.6, 1.7, 10.1, 10.2, 10.3, 10.4, 11.4_

## 6. Tests from the feature description

- [ ] 11. Test: target parsing
  - Slack user mentions of mapped people; plain-text team tags (`@finops`, `@secops`, and a tag from `people.json` such as `@finance`); several targets in one message in order of first mention without duplicates; no targets (plain text, an unmapped user, an unknown `@word`); user-group mention with a matching and a non-matching handle; the caller's own mention is not a target
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8_

- [ ] 12. Test: message formatting for each decision
  - One case per decision in the design table, with the exact expected text from the feature description (including `1.58 bits · 10.41 of 12 bits left this week`, `computed in code`, `no new information, 0 bits`, the weekday, the FLOOR sentence for `POSSESSED`)
  - Buttons: Request a line on `NO_LINE`; Request access only when `routes.accessRequest` exists on `NO_LINE`, `NOT_ANSWERABLE` and `REFUSED_FLOOR`; none on any other decision
  - The sealed reply is byte-identical (text and blocks, compared as JSON strings) for many different sealed results: different callers, targets, texts, topics and stray fields such as `value`, `routes`, `bits`, `lineId` and `agent`; it has no button
  - Escaping of `&`, `<`, `>`; no reply contains the question text
  - _Requirements: 6.5, 6.6, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 7.13, 7.14, 7.15, 8.1, 8.2, 8.5_

- [ ] 13. Test: handler with a mocked Exchange and a mocked Slack client
  - Dedupe: the same `event_id` twice, and a `message` plus an `app_mention` for the same `channel:ts`, place one call and post one set of replies; a retry during the first request is ignored
  - Request shape: `{ callerJack, text, source: "slack", sourceRef: event_id, wait: true }`, with group mentions replaced by `@handle`
  - Thread replies: every reply uses the message's `thread_ts` or its `ts`; two targets give two replies in result order; a pending target does not delay the other
  - Update after a familiar answers: the summoning message is posted once, polls happen every 2 s (fake clock), `chat.update` edits the same `ts` with the answer, no second message is posted; after 10 minutes without an answer the same message becomes "Wenn's familiar isn't answering"; a failed poll is retried
  - Ignored: bot messages, edits, other subtypes and messages with no target post nothing and call nothing
  - Unknown caller: ephemeral note, no call; `UNKNOWN_CALLER` from the Exchange gives the same note
  - App unreachable and a 500: one thread reply "The switchboard is down. Try again in a minute." and one log line with no message text
  - Sealed result: reply is the sealed text, no button, and the log line holds the decision only
  - _Requirements: 2.3, 2.4, 2.5, 2.6, 4.2, 4.3, 4.5, 5.1, 5.2, 5.3, 5.7, 6.1, 6.2, 6.3, 7.4, 8.6, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

## 7. Final checks

- [ ] 14. Final checkpoint
  - Run `npm run typecheck`, `npm test`, `npm run test:leak` and `npm run check:pii` with no Slack tokens set; confirm the bot refuses to start with a message naming the missing token when run without them
  - Confirm `.github/workflows/ci.yml` is unchanged and that `git status` shows no change in `core/`, `vaults/`, `data/`, `prompts/`, `submission/` or `seance-familiar/`, and that no `.env`, token or database file is tracked
  - _Requirements: 1.3, 1.4, 1.7, 8.2, 11.5, 11.6_
