# Requirements: polish-pass (spec 12)

Visual and UX flaws found by a full mock run at 1440×900, 1280×800 and 390px. Frontend only. `e2e/attack-path.spec.ts` and `e2e/landing.spec.ts` stay unchanged and green; test ids, texts the tests read, and the spec 8–11 look and layout stay. `core/` and the server are not touched.

## 1. Selects never hug their edges
1.1 Every `<select>` (Viewing as, Ask as, the builder's, The Desk's) uses the shared `Select` in `components/ui/input.tsx`.
1.2 The select is `appearance: none` with 14px left padding and 38px right padding.
1.3 A 14px lucide `ChevronDown` sits 14px from the right edge, vertically centred, `pointer-events: none`, muted, gilt on focus.
1.4 Text stays vertically centred at the existing heights.
1.5 The select is wrapped in a `relative` span; `id`, label association and accessible name stay ("Viewing as" is still a combobox with that name).

## 2. Breathing room at the page edges
2.1 Main column padding: 32px top, 64px bottom; sides unchanged.
2.2 Side menu: 22px top padding; the Viewing as block keeps 16px from the bottom.
2.3 Under 820px: at least 16px between any content and the screen edge, including the top bar and the horizontally scrolling menu.

## 3. Board labels never sit on plates
3.1 The three engraved labels ("Agents · they answer", "Callers · they ask", "Spirit telephone · est. 1920") show only when the measured board face is 760px or wider.
3.2 The ghost text shows only when the face is 860px or wider.
3.3 Both thresholds are unit-tested.

## 4. Plug in an agent: a new step starts calm
4.1 A field shows its message only when touched (blur), or when Next or Download is pressed while that field's step is the current one.
4.2 Moving to a new step never marks its fields.
4.3 The preview's red box lists only messages that are shown.
4.4 Unit test: Next on step 1 leaves step 2 without messages until a field is touched or Next is pressed on step 2.

## 5. The Line
5.1 "Ask as" defaults to the viewer when the viewer is a person; otherwise to the first person who has a line (Ana in the sample).
5.2 Under 480px wide the Question placeholder is "Tag someone with @…".

## 6. The Desk: one admin token
6.1 One "Admin token" field, inside the closed Advanced section, above two rows: "Test model", and the demo controls (Reset, Advance one week). All use that token.
6.2 The model section keeps the dial, the three model cards, the one-line status and "Keys are never shown or entered here."
6.3 12px between the status line and anything under it.

## 7. The Vault with nothing to show
7.1 When the viewer owns no secrets: "You don't own any secrets." and a secondary button "View as <first team that owns secrets>".
7.2 The button switches the viewer, with the same effect as the Viewing as select.

## 8. Gates and finish
8.1 typecheck, test, test:leak, test:vercel, check:pii, build and test:e2e green on Node 22.
8.2 Production build with `LLM_PROVIDER=rules`; viewport screenshots at 1440×900, 1280×800 and 390×844 of the listed screens, committed to the orphan branch `screenshots/polish-pass` and embedded in the PR with commit-pinned `?raw=true` URLs. PR into main via `gh api`.
