# Design: line-live (spec 11)

## Server
`server/api/agents.ts` adds `agentsApi(app).questions`, registered in `server/api/index.ts` and `server/api/router.ts` as `GET agents/:jack/questions`. It checks the jack is a vault team (`store.people()` with `answeredBy === "vault"`), loads the vault through `app.vaults.get` and maps `policy.questions` to `{ id, topic, says }`. A vault with no valid policy returns an empty list. No viewer is needed: the same texts already reach any caller in a NOT_ANSWERABLE reply.

## Client lib
- `lib/viewer.ts`: `viewerOptions(jacks, mode)` (people, teams, admin in local) and `usableViewer(stored, jacks, mode)`.
- `lib/guided.ts`: `stepState(...)`, storage helpers for `seance.guided` and `seance.try-open`, `lineOpen(lines)` (Ana to FinOps is OPEN).
- `lib/api.ts`: `questions(jack)`.
- `lib/seance-context.tsx`: viewer resolved with the jacks.

## Components
- `components/calls/try-drawer.tsx`: disclosure; owns open state and storage.
- `components/calls/composer.tsx`: "Ask as" from jacks, templates line; no chips.
- `components/calls/guided-demo.tsx`: the step card and "More to try".
- `components/calls/call-card.tsx`: source tag.
- `app/(exchange)/calls/page.tsx`: new header, drawer, empty feed line; the page places guided calls through one `ring` function shared with the composer.
- `components/shell/viewer-switch.tsx`: takes `jacks`.
- Settings page: Demo controls inside Advanced.

## Guided step
Rung ids = stored ids plus ATTACK_CHIPS whose caller and text appear in the feed (results with `createdAt >= since`). "Start over" stores an empty list with `since = now`, so the feed calls already there no longer count.
