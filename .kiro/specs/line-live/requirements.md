# Requirements: line-live (spec 11)

The Line (`/calls`) still looks like a scripted demo. This spec makes it the live log of every call (from Slack or the web), moves the ask box and the demo into a "Try it without Slack" drawer, and derives every list from data. Source: `spec-11-line-live.md`.

## R1 Non-negotiables
1. `e2e/attack-path.spec.ts` and `e2e/landing.spec.ts` pass unchanged: the "Viewing as" combobox with its "Ana" default in sandbox, no `slack-chip`, "The switchboard is quiet.", chips `attack-1`…`attack-5`, `other-sealed`, `other-quote` (each visible when clicked, attack-5 also after a round trip to the Switchboard), the exact text "First approve Ana's line: Viewing as → FinOps", and `call-card`.
2. Spec 8 to 10 look, compact sizes and every other test id stay. typecheck, test, test:leak, test:vercel, check:pii, build and test:e2e stay green on Node 22. `core/` is untouched.
3. The only server change is one read-only endpoint (R4).

## R2 The Line is the live log
1. Header: eyebrow "The Line · live calls", h1 "Who's on the line?", sentence "Every call, from Slack or the web, comes back as a slip with one stamp."
2. Order: the drawer, then "Slips off the wire" with the Line meters beside it.
3. Each slip shows a small tag "via Slack" or "via the web" next to the time, from `CallResult.source`.
4. Empty feed: "The switchboard is quiet." plus the muted line "Tag an agent in Slack, or try it below without Slack."

## R3 "Try it without Slack" drawer
1. Disclosure with a header button (`aria-expanded`, `aria-controls`), plate "Try it without Slack" and a chevron. Open by default in sandbox or when `status.slack.online` is false; closed by default when Slack is online. The choice is kept in `sessionStorage` `seance.try-open` (try/catch).
2. Composer: "Ask as" lists every person jack from state, default the viewer if a person, else the first person. No "Calling as". Question box with @-autocomplete and "Ring the line". When the text tags an agent, a muted line "<Agent> can answer:" with up to three template chips; a chip inserts "@<agent> " plus the template text with `{placeholders}` left in.
3. Guided demo: one step at a time ("Step 2 of 5"), asker avatar and name from state, the question, one "Ring it" button with the step's test id. The current step is the first not rung; rung means this browser rang it (`sessionStorage` `seance.guided`) or the feed holds a call with the same caller and text.
4. Step 5 needs Ana's line to FinOps open. Otherwise the card shows "First approve Ana's line: Viewing as → FinOps" and a link "Open the Switchboard" (`/lines`) beside the visible button. After step 5: "Done. See what leaked in The Vault." with a link to `/secrets` and "Start over".
5. "More to try": the four `OTHER_CHIPS` as small chips with initial avatar and short label; the full question in `title` and the accessible name.
6. The guided demo and "More to try" are the only places that name Ana, Ben or a question in advance.

## R4 Question templates endpoint
`GET /api/agents/:jack/questions` returns `{ jack, questions: [{ id, topic, says }] }` from the vault's `vault-policy.json`. Nothing else from the policy. 404 for an unknown jack or a familiar.

## R5 "Viewing as" from data
Options are the jacks in state: people (state order), then teams, then "Admin" in local mode only. The stored choice is kept when still known; otherwise the default. Before state loads the stored choice is shown and sent.

## R6 The Desk
"Demo controls" moves into the closed "Advanced" section.

## R7 Tests and finish
Unit tests for each section. Production build with `LLM_PROVIDER=rules`; 1440 × 900 screenshots on the orphan branch `screenshots/line-live`; PR into main via `gh api`.
