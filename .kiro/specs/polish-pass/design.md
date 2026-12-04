# Design: polish-pass (spec 12)

## 1. Select (`components/ui/input.tsx`)
`Select` renders `<span class="group/select relative block w-full">` around `<select class="appearance-none pl-[14px] pr-[38px] h-9 …">` and a `ChevronDown` (`h-3.5 w-3.5 absolute right-[14px] top-1/2 -translate-y-1/2 pointer-events-none text-muted group-focus-within/select:text-gilt`). A new `wrapClassName` prop sizes the wrapper, so callers move width and flex classes there (Ask as `w-32`, Slack person `w-40`, Viewing as `flex-1` under 820px). All other props, including `id`, `aria-label` and `aria-describedby`, still go to the `<select>`. The builder's raw `<select>` for a secret's file becomes `Select`.

## 2. Page edges (`components/shell/*`)
- `main`: `pt-8 pb-16`, side padding unchanged (`clamp(16px, 2.5vw, 32px)`).
- Side menu: `pt-[22px] pb-4` from 820px; under 820px `px-4 pt-4 pb-4`, so the top bar, the scrolling nav and Viewing as sit 16px from the screen edge.

## 3. Board labels (`components/switchboard/board.tsx`)
`showLabels(w)` is true at `w >= 760`, `showGhost(w)` at `w >= 860`, where `w` is the face width `useFaceWidth` already measures. Before the first measure (server render, jsdom) both are true, as `boxSizes` treats an unmeasured face. The labels and ghost text render only when their function is true.

## 4. Builder (`lib/builder.ts`, `components/builder/builder.tsx`)
- `submitted` becomes a set of step indexes. Next and Download add the current step only.
- `shownIssues(issues, touched, submitted)`: field issues (name, handle, owner) show when touched or when step 1 (Nameplate) is in `submitted`; floor issues when touched or step 3 (Floors) is in `submitted`.
- `Issues.general` items carry the step they belong to (callers 6, secrets 3, questions 4, files 2, other policy issues 1). A general item shows when its step is in `submitted`, or when its step was acted on (`step:6` is touched by "Patch the cord", since the Callers step has no Next).
- The preview's red box lists exactly the shown messages.

## 5. The Line (`components/calls/composer.tsx`)
- `askAsDefault(people, viewer, lines)`: the viewer if a person, else the first person with a line from them, else the first person. `TryDrawer` passes the board's lines to `Composer`.
- `useNarrow()` follows `matchMedia("(max-width: 479px)")`; when true the placeholder is "Tag someone with @…".

## 6. The Desk (`components/settings/*`, `app/(exchange)/settings/page.tsx`)
- `ModelSection` shows only the status line and the sandbox quota line, in a `gap-3` column. The model `Section` uses `gap-3`, so the status line has 12px below it.
- `AdminControls` (replaces `DemoControls`) holds the one token in component state and renders: the "Admin token" field, a row with "Test model" and its result, a row with Reset and Advance one week and their result. It sits in the "Demo controls" section inside Advanced.

## 7. The Vault (`app/(exchange)/secrets/page.tsx`)
When the list is empty the page polls settings and picks the first team (other than the viewer) whose vault reports `counts.secrets > 0`; until settings arrive it falls back to the first vault team. It renders "You don't own any secrets." and a secondary small button "View as <name>" that calls `setViewer`, the same call the Viewing as select makes.
