# Design: ui-polish (spec 10)

## 1. possessionOf (`server/api/derive.ts`)
Walk the chain from newest to oldest over POSSESSED tickets of the line. Remember the first (latest) one and stop at the first one with `reasons`. Use that ticket (or the latest when none has reasons) for `at`, `reasons` and the narrowing window.

## 2. Builder (`lib/builder.ts`, `components/builder/*`)
- `Issues` gains `fields` (handle, owner, name). Schema messages from `validatePolicy` are mapped by path to plain words: `owner` goes to the owner field, other paths to one fixed sentence each. Raw text is dropped.
- `shownIssues(issues, touched, submitted)` filters what the UI may show: a field's issue once touched, everything once submitted. Callers and mapped general issues show only after submit.
- The Builder keeps `touched` (set of keys, set on blur) and `submitted` (set by Next). The handle and owner inputs keep what was typed (no silent `@` prefix) so a missing `@` can be explained.
- `Field` renders an optional message under its input. The preview's red list renders only when something is shown. A muted line precedes the Download button while issues remain.
- Download is a real `disabled` button; Next is what reveals everything.

## 3. The Desk (`components/settings/model-section.tsx`)
`modelLine(model)` builds the one line from `dialPosition` (rules when provider is rules, status is rules or quota is used up). Status `down` reads offline, every other status reads ready. Quota left stays as its own muted line in the sandbox.
