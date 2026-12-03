# Requirements: ui-polish (spec 10)

Three first-impression fixes after spec 9. Nothing else changes: e2e files, test ids, API shapes, `core/` and the compact look stay as they are. The only server file touched is `server/api/derive.ts`.

## 1. The Crypt keeps its reasons
1.1 `possessionOf` returns the latest POSSESSED ticket for the line that has reasons. Only when none has reasons does it return the latest one.
1.2 `at` and `narrowing` come from the ticket chosen in 1.1.
1.3 A later call on a possessed line (Ben asking "Vendor approved?") leaves FLOOR, PROBE and the 3-question narrowing unchanged.

## 2. Plug in an agent: no errors before the person has done anything
2.1 An issue shows only after its field was touched (blur) or after the person pressed Next or Download. Until then the preview shows no red box.
2.2 No raw schema text is ever rendered. Messages: handle "Start with @, then letters, digits, - or _ (like @finops)."; owner "Pick an owner like @finops."; name "Give the jack a name."; floors and replies as before.
2.3 Each field message appears next to its field.
2.4 Download stays disabled while issues remain, with one muted line above it: "Fix the marked fields to download."

## 3. The Desk: model status in one plain line
3.1 One muted 12px line under the dial replaces the Provider, Model and Status pairs, keeping `data-testid="provider"` and `data-provider-id`.
3.2 Rules provider or quota used up: "Answers come from rules". Otherwise "<Local model | Hosted model> · <model name> · <ready | offline>".

## Gates
typecheck, test, test:leak, test:vercel, check:pii, build and test:e2e green on Node 22.
