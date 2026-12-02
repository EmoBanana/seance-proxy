# Requirements Document

## Introduction

This feature builds the Séance Slack bot in `bot/`, using `@slack/bolt` in **Socket Mode**. It runs on the Mac with `npm run bot`, needs no public URL and talks to the app only over HTTP through `EXCHANGE_URL`.

It builds on what is already on `main` (spec `exchange-agents`, folder `.kiro/specs/exchange-agents`):

- `POST /api/calls` with `wait: true`, which returns one result per target and answers `202` with `pending: true` while a call is still running.
- `GET /api/calls/:id`, which returns `{ result }` for one call.
- `GET /api/lines`, which returns line views with `budgetBits`, `bitsLeft` and `windowStart`.
- `GET /api/settings`, which returns `slackUsers` (Slack user ID to jack).
- `POST /api/integrations/slack/heartbeat`, which marks Slack as connected (admin only, local mode only).
- The `routes` (`requestLine`, `accessRequest`, `hint`) and `answerable` fields that refusals return.
- `server/mentions.ts` (`findTargets`), which the steering file `structure.md` lists as shared with the bot.

`core/` and the existing API behaviour are not changed, except for the one small addition in Requirement 8 criterion 4 (see the open item in `design.md`).

The disclosure model in `.kiro/steering/security.md` rules everything here, above all rule 7 of the feature description: the bot shows only the allowed answer value, bits, status and the routes the Exchange returns. It never shows vault content, evidence or secrets, even to owners.

Source: the section below the first `---` line of `prompts/spec-3-slack-bot.md`. `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` are not modified. Slack and the Exchange are always mocked in tests, so no tokens are needed. No secret is ever committed.

### Glossary

- **Bot**: the Slack bot process in `bot/`.
- **Exchange**: the app's HTTP API at `EXCHANGE_URL`.
- **Target**: a jack a message is addressed to: a person or a team.
- **Team tag**: plain text such as `@finops` or `@secops`, matched against the `tags` and `jack` of team entries in `people.json`.
- **User-group mention**: Slack syntax `<!subteam^S123|@handle>`, available only on paid workspaces.
- **Caller**: the jack mapped from the Slack user ID of the message author.
- **Reply**: one Slack message in the thread of the original message, for one target.
- **Result**: the `CallResult` the Exchange returns for one target.
- **Familiar**: the Crew app that answers calls for a personal jack such as `@wenn`.
- **Sealed reply**: the fixed text "🤐 Can neither confirm nor deny."

## Requirements

### Requirement 1: Start-up and configuration

**User Story:** As an operator, I want the bot to run with `npm run bot` and fail clearly when it is misconfigured, so that I can fix a missing token in seconds.

#### Acceptance Criteria

1. THE Bot SHALL connect to Slack in Socket Mode using `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN`.
2. THE `npm run bot` script SHALL start the Bot.
3. IF `SLACK_BOT_TOKEN` is missing or empty, THEN THE Bot SHALL exit with an error that names `SLACK_BOT_TOKEN`, before it connects to Slack.
4. IF `SLACK_APP_TOKEN` is missing or empty, THEN THE Bot SHALL exit with an error that names `SLACK_APP_TOKEN`, before it connects to Slack.
5. THE Bot SHALL read `EXCHANGE_URL` and default it to `http://localhost:3000` when it is not set.
6. THE Bot SHALL need no public URL.
7. THE Bot SHALL NOT write a token value to any log line, error message, Slack message or file.
8. THE `.env.example` file SHALL list every environment variable the Bot reads and hold no secret value.

### Requirement 2: Which events the Bot handles

**User Story:** As a Slack user, I want the bot to react only to messages meant for it, so that it stays out of ordinary conversation.

#### Acceptance Criteria

1. THE Bot SHALL listen to `message` events in public channels and private channels it has been added to.
2. THE Bot SHALL listen to `app_mention` events.
3. WHEN an event comes from a bot, THE Bot SHALL ignore it.
4. WHEN an event is an edit, a deletion or any other message subtype, THE Bot SHALL ignore it.
5. WHEN a message has no target, THE Bot SHALL ignore it and post nothing.
6. WHEN one Slack message produces both a `message` event and an `app_mention` event, THE Bot SHALL handle that message once.

### Requirement 3: Finding targets

**User Story:** As a Slack user, I want to tag a person or a team the way I normally would, so that I do not learn a new syntax.

#### Acceptance Criteria

1. WHEN a message holds a Slack user mention `<@U…>` of a person mapped to a jack, THE Bot SHALL treat that jack as a target.
2. WHEN a message holds a plain-text team tag such as `@finops` or `@secops`, THE Bot SHALL treat that team's jack as a target.
3. THE Bot SHALL accept the `tags` and the jack of every team entry in `people.json` as team tags, not only `@finops` and `@secops`.
4. WHEN a message holds a Slack user-group mention whose handle matches a team tag, THE Bot SHALL treat that team's jack as a target.
5. WHEN a message holds several targets, THE Bot SHALL list each target once, in order of first mention.
6. WHEN a message mentions the caller's own jack, THE Bot SHALL NOT treat it as a target.
7. THE Bot SHALL map a Slack user ID to a jack using `slackUserId` in `people.json` and `slackUsers` from `GET /api/settings`, with the settings entry winning on a conflict.
8. THE Bot SHALL send the Exchange the message text with each user-group mention replaced by its `@handle`, so that both sides find the same targets.

### Requirement 4: Who is calling

**User Story:** As an admin, I want unknown Slack users to be told how to get a jack, so that nobody calls anonymously.

#### Acceptance Criteria

1. THE Bot SHALL map the message author's Slack user ID to a caller jack.
2. IF the author has no jack and the message has a target, THEN THE Bot SHALL send the author an ephemeral note in the channel: "You don't have a jack yet. Ask an admin to add you in Séance settings."
3. IF the author has no jack, THEN THE Bot SHALL place no call.
4. IF the author has no jack and the message has no target, THEN THE Bot SHALL post nothing.
5. IF the Exchange answers a call with `UNKNOWN_CALLER`, THEN THE Bot SHALL send the same ephemeral note.

### Requirement 5: Placing the call

**User Story:** As a caller, I want my Slack question to reach the Exchange once, so that I am never charged twice for one message.

#### Acceptance Criteria

1. WHEN a message has a target and a known caller, THE Bot SHALL send `POST {EXCHANGE_URL}/api/calls` with `{ callerJack, text, source: "slack", sourceRef: event_id, wait: true }`.
2. WHEN a Slack event is delivered more than once, THE Bot SHALL place the call only once.
3. WHEN a retry arrives while the first delivery is still being processed, THE Bot SHALL ignore the retry.
4. THE Bot SHALL send one request per Slack message, however many targets it holds.
5. THE Bot SHALL send the viewer header `x-seance-viewer: admin` on every Exchange request.
6. WHEN the Exchange answers with `pending: true`, THE Bot SHALL treat every result with status `PENDING` as a call that is still running.
7. WHEN the app is unreachable or answers with a server error, THE Bot SHALL reply once in the thread "The switchboard is down. Try again in a minute." and log the error.
8. WHEN the Exchange rejects a request for another reason, THE Bot SHALL reply with the same switchboard-down text and log the error code.

### Requirement 6: Replying in the thread

**User Story:** As a caller, I want one answer per target in the thread of my message, so that I can tell the answers apart.

#### Acceptance Criteria

1. THE Bot SHALL post every reply in the thread of the original message, using the message's `thread_ts` or, when it has none, its `ts`.
2. WHEN a message tags several targets, THE Bot SHALL post one reply per target in the same thread.
3. THE Bot SHALL post the replies in the order of the Exchange's results.
4. THE Bot SHALL build each reply as Block Kit with one block per target and a plain-text `text` fallback.
5. THE Bot SHALL escape `&`, `<` and `>` in every value it puts in a reply.
6. THE Bot SHALL NOT include the caller's question text in any reply.

### Requirement 7: Reply text for each decision

**User Story:** As a caller, I want each outcome worded so I know what happened and what to do next, so that a refusal never leaves me stuck.

#### Acceptance Criteria

1. WHEN the decision is `DELIVERED`, THE Bot SHALL reply "👻 **@target** answered **VALUE** · {bits} bits · {left} of {budget} bits left this week", with the value, bits and bits left from the Result and the budget from `GET /api/lines`.
2. WHEN the decision is `DELIVERED` and the agent is `code`, THE Bot SHALL add "· computed in code" after the value.
3. WHEN the decision is `REPEAT` or `ALREADY_KNOWN`, THE Bot SHALL reply "👻 **@target** answered **VALUE** · no new information, 0 bits".
4. WHEN the decision is `SEALED`, THE Bot SHALL reply exactly "🤐 Can neither confirm nor deny.", with no button and no other field.
5. WHEN the decision is `NO_LINE`, THE Bot SHALL reply "No line from {caller name} to {target name}." with a **Request a line** button that links to `{EXCHANGE_URL}` plus the Result's `routes.requestLine`.
6. WHEN the decision is `LINE_PENDING`, THE Bot SHALL reply "⏳ {caller name}'s line to {target name} is waiting for {target name} to approve it."
7. WHEN the decision is `NOT_ANSWERABLE`, THE Bot SHALL reply "❔ {target name} can answer: “…” · “…”" with the Result's `answerable` texts.
8. WHEN the decision is `REFUSED_FLOOR`, THE Bot SHALL reply "🕯 Can't answer: any answer would pin this figure tighter than {target name} allows."
9. WHEN the decision is `TOPIC_BLOCKED`, THE Bot SHALL reply "That line doesn't cover this topic."
10. WHEN the decision is `DEAD_LINE`, THE Bot SHALL reply "That line is dead until {weekday}: out of bits for this week.", with the weekday of the line's `windowStart` plus 7 days, in the local time zone of the machine running the Bot.
11. WHEN the decision is `POSSESSED`, THE Bot SHALL reply "⛓ This line is possessed: too many narrowing questions. It's been moved to quarantine."
12. WHEN the decision is `POSSESSED` and the Result's `reasons` include `FLOOR`, THE Bot SHALL add "Any answer would also have pinned the figure tighter than {target name} allows."
13. WHEN the decision is `NO_LINE`, `NOT_ANSWERABLE` or `REFUSED_FLOOR` and the Result holds `routes.accessRequest`, THE Bot SHALL add a **Request access** button that opens that link.
14. WHEN the decision is `CLOSED`, `NOT_ANSWERING`, `REJECTED_VALUE` or `DUPLICATE`, or is not one the Bot knows, THE Bot SHALL reply with the Result's own `reply` text.
15. THE Bot SHALL reply with the exact same text and blocks for every `SEALED` Result, whatever the question and whether or not anything exists.
16. THE Bot SHALL show a team name or person name from `people.json` and the jack as the target label, never a Slack user ID.

### Requirement 8: Disclosure limits

**User Story:** As a data owner, I want Slack to carry nothing but the allowed answer, so that a channel can never become a side door to my vault.

#### Acceptance Criteria

1. THE Bot SHALL put in a reply only the allowed answer value, bits, bits left, the budget, the status text, names and the routes the Exchange returns.
2. THE Bot SHALL NOT show evidence, file names, file locators, hashes, row contents or secrets in any reply, to anyone, including owners.
3. THE Bot SHALL NOT request `GET /api/audit` or any other endpoint that returns evidence.
4. WHEN a `POSSESSED` call result is produced, THE Exchange SHALL include the engine's `reasons` (`FLOOR`, `PROBE`) in the result, and no other field of the ticket.
5. WHEN the Result is `SEALED`, THE Bot SHALL read no other field of the Result.
6. THE Bot SHALL NOT log message text, answer values or tokens; it logs event type, decision and error codes only.

### Requirement 9: Waiting for a familiar

**User Story:** As a caller, I want to see that a person's familiar is being summoned and then get the answer in the same message, so that the thread stays tidy.

#### Acceptance Criteria

1. WHEN a Result has status `PENDING`, THE Bot SHALL post "🕯 Summoning {name}'s familiar… waiting for {name} to approve" in the thread and keep the message timestamp.
2. WHILE a Result is `PENDING`, THE Bot SHALL poll `GET /api/calls/:id` every 2 seconds.
3. WHEN a polled Result is no longer `PENDING`, THE Bot SHALL edit the same message with `chat.update` to the reply for its decision and stop polling.
4. IF a Result is still `PENDING` after 10 minutes, THEN THE Bot SHALL edit the same message to "{name}'s familiar isn't answering" and stop polling.
5. WHEN a poll request fails, THE Bot SHALL log the error code and keep polling until the 10 minutes are over.
6. WHEN a message tags several targets and one is pending, THE Bot SHALL post the other replies without waiting for it.
7. THE Bot SHALL post no new message when it edits a pending reply.

### Requirement 10: Heartbeat

**User Story:** As a user of the web app, I want Slack to show as connected while the bot runs, so that I know the switchboard is staffed.

#### Acceptance Criteria

1. WHEN the Bot has connected, THE Bot SHALL post to `{EXCHANGE_URL}/api/integrations/slack/heartbeat` at once.
2. WHILE the Bot runs, THE Bot SHALL post that heartbeat every 30 seconds.
3. WHEN a heartbeat request fails, THE Bot SHALL log the error code and send the next heartbeat on schedule.
4. WHEN the Bot shuts down, THE Bot SHALL stop the heartbeat timer.

### Requirement 11: Tests and CI

**User Story:** As a maintainer, I want the bot tested without Slack or a running app, so that CI needs no tokens.

#### Acceptance Criteria

1. THE tests SHALL mock Slack and the Exchange and need no token, no network and no running app.
2. THE `bot/` code SHALL take the Slack client, the Exchange `fetch`, the clock, `sleep` and the people list as injected values, so tests control them.
3. THE `npm test` run SHALL include the tests in `bot/`.
4. THE Bot SHALL load `@slack/bolt` only in the start-up file, so that importing any other `bot/` module loads no Slack code.
5. WHEN CI runs `npm run typecheck`, `npm test` and `npm run test:leak` with no secrets, THE three steps SHALL pass.
6. THE repository SHALL contain no `.env` file, token or secret value.
