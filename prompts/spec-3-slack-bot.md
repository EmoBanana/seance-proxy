# Spec 3: slack-bot

How to use: create the Slack app from `slack-app-manifest.yml` first and put both tokens in `.env` (see the start-here guide). Then new **Feature spec** → **Requirements-first** → name `slack-bot` → paste below the line → **Run all tasks**.

Model: Auto. Budget: about 250 credits.

---

Build the Séance Slack bot in `bot/` with `@slack/bolt` in **Socket Mode**. It runs on the Mac (`npm run bot`), needs no public URL, and talks to the app through `EXCHANGE_URL`.

## Behaviour
1. Listen to `message` events in channels and private channels the bot has been added to, plus `app_mention`. Ignore bot messages, edits and messages with no target.
2. Targets: Slack user mentions (`<@U…>`) of people mapped to a jack, and plain-text team tags (`@finops`, `@secops`, and any team jack in `people.json`). The free Slack plan has no user groups, so plain-text tags are the main way to tag teams; also accept Slack user-group mentions if the workspace has them.
3. Caller: map the message author's Slack user ID to a jack. Unknown callers get a short ephemeral note: "You don't have a jack yet. Ask an admin to add you in Séance settings."
4. Place the call: `POST {EXCHANGE_URL}/api/calls` with `{ callerJack, text, source: "slack", sourceRef: event_id, wait: true }`. Dedupe on `event_id` (Slack retries).
5. Reply **in the thread** with Block Kit, one block per target:
   - Delivered: "👻 **@secops** answered **COMPLIANT** · 1.58 bits · 10.41 of 12 bits left this week" (add "· computed in code" when the agent was `code`, for example "👻 **@devops** answered **QUOTE_RM12K** · computed in code · 2.32 bits · 21.67 of 24 bits left this week")
   - Ringing a familiar: "🕯️ Summoning Wenn's familiar… waiting for Wenn to approve", then **edit the same message** (`chat.update`) when the answer arrives (poll `GET /api/calls/:id` every 2 s for up to 10 minutes; then "Wenn's familiar isn't answering").
   - Repeat or already known: "👻 **@finops** answered **NO** · no new information, 0 bits"
   - Sealed: "🤐 Can neither confirm nor deny." Always exactly this text, with no buttons, whatever the question and whether or not anything exists.
   - No line: "No line from Ana to FinOps." + **Request a line** button (link to `/lines?request=@finops` in the app).
   - Line pending: "⏳ Ana's line to FinOps is waiting for FinOps to approve it."
   - Not answerable: "❔ FinOps can answer: “Is there at least {amount} left in the {category} budget this quarter?” · “Is {vendor} an approved vendor?”" (the line's `says` texts).
   - Refused by the floor: "🕯️ Can't answer: any answer would pin this figure tighter than FinOps allows."
   - Topic blocked: "That line doesn't cover this topic."
   - Dead: "That line is dead until <weekday>: out of bits for this week."
   - Possessed: "⛓️ This line is possessed: too many narrowing questions. It's been moved to quarantine." When the reasons include FLOOR, add "Any answer would also have pinned the figure tighter than FinOps allows."
   - On No line, Not answerable and Refused by the floor, when the Exchange returns an access-request route, add a **Request access** button that opens it (the question is already filled in as the justification).
6. Post a heartbeat to `POST {EXCHANGE_URL}/api/integrations/slack/heartbeat` every 30 s so the UI shows Slack as connected.
7. Never echo vault content, never include anything except the allowed answer value, bits, status and the routes the Exchange returns. Never show evidence or secrets in Slack, even to owners.

## Requirements (EARS)
- WHEN a Slack event is delivered more than once, THE bot SHALL place the call only once.
- WHEN a message tags several targets, THE bot SHALL reply once per target in the same thread.
- WHEN the app is unreachable, THE bot SHALL reply "The switchboard is down. Try again in a minute." and log the error.
- THE bot SHALL start with a clear error if `SLACK_BOT_TOKEN` or `SLACK_APP_TOKEN` is missing.

## Tests
- Unit tests for target parsing (user mentions, plain-text team tags, multiple targets, no targets).
- Message formatting for each decision; the sealed reply is byte-identical for every sealed question.
- Handler test with a mocked Exchange and a mocked Slack client (dedupe, thread replies, update after familiar answers).
