# Design Document

## Overview

A visual and structural simplification on top of the same API client, context and pollers. Pure logic goes to `lib/patchbay.ts` with unit tests; presentation goes to `components/patchbay/` and takes plain props. The Midnight Exchange tokens, fonts and buttons do not change. Visual values (colours, sizes, copy) come from the mockups, translated to Tailwind classes; the mockups' template syntax is not copied.

```mermaid
flowchart TD
  PAGE["app/(exchange)/lines/page.tsx"] --> BAY[components/patchbay/patch-bay.tsx: grid, headers, cells]
  PAGE --> SIDE[components/patchbay/side-panel.tsx: request, approval, line, empty]
  PAGE --> FILT[components/patchbay/filters.tsx: Ring for…, chips]
  BAY --> LIB[lib/patchbay.ts: buildBay, cellLook, defaultSelection, filters, roving]
  SIDE --> REQ[components/patchbay/request-panel.tsx + new-line form]
```

## Files

| Path | Change |
|---|---|
| `lib/patchbay.ts` (+ test) | new: `buildBay`, `cellLook`, `lineWord`, `cellLabel`, `defaultSelection`, `matchesFilter`, `matchesSearch`, `moveFocus` |
| `lib/board.ts` (+ test) | trimmed to what is still used: `Visual`, `visualOf`, `isDrawn`, `COLOR`, `WORD`, `worstOf`, `isAgent`, `lampOf`, `costBits`, `costNote`; slots, cords, tags, focus, panels and the search are deleted |
| `components/patchbay/*` (+ test) | new: `patch-bay.tsx`, `jack-cell.tsx`, `filters.tsx`, `side-panel.tsx`, `request-panel.tsx`, `line-panel.tsx`, `attention.tsx` |
| `components/switchboard/*` | deleted (board, directory, how-to-read, panel-toolbar, patch-card, request-banner, requests-card); the request card moves to `components/patchbay/request-panel.tsx` |
| `components/lines/lines-table.tsx`, `lines.test.tsx` | deleted: the directory was its only user |
| `components/lines/new-line-form.tsx` | gains `fixedFrom`, `fixedTo`, `compact` and `labels` props; the sheet keeps today's behaviour and labels |
| `components/shell/*` | `sandbox-banner`, `model-chip`, `status-chips`, `lamp` deleted; `nav` and `side-menu` simplified; `atmosphere` simplified |
| `components/page-header.tsx` | eyebrow, h1, one sentence |
| `components/calls/line-meters.tsx` | deleted |
| `app/globals.css` | animations pruned; `sp-breathe*`, orbs and grain jitter removed |

## Patch bay logic (`lib/patchbay.ts`)

- **Columns**: `jacks.filter(isAgent)` in the order the API returns them. When any carries `panel`, columns are stably grouped by `panel` (first appearance order) and `groups` lists `{ name, span }`; jacks without a panel fall under "Other" only when some jack has one.
- **Rows**: unique `from` of all lines, in order of the jack list, plus the viewer's own jack when the viewer is a jack of kind `person` (not Admin, who has no jack). A self cell (row id equals column id) is drawn as a blank, non-interactive spacer and skipped by arrow keys.
- **Cell**: all lines of the pair; the shown line is the first non-`CLOSED` one by most recent activity, else the most recent closed one. A cell without a line is empty. Key: `${from}|${to}`.
- **Look** (`cellLook`): OPEN `{ size 16, fill ecto, glow }`, REQUESTED `{ size 17, ring amber 3px, flicker }`, POSSESSED `{ size 18, red, mark ×, glow }`, DEAD `{ size 10, slate }`, CLOSED and empty `{ size 0 }`. At scale (more than 6 columns or rows) sockets shrink to 28 px and the cores to 12, 13, 14 and 10 px as in the Scale mockup.
- **Lamps**: a column or row lamp is the worst status of its lines: possessed, then waiting (a requested line, or a familiar approval waiting for the viewer on that column), then live; no lines gives a muted lamp. A column whose jack is the target of a pending call (`state.pendingCalls`) gets `ringing`, which flickers fast.
- **Default selection**: the first request the viewer may decide (`decidable`), else the first familiar approval (the cell of its `from` and `to`, an empty cell when the pair has no line), else the line with the latest activity (`activity` from `/api/calls` `updatedAt`, else `approvedAt`), else the first cell. The user's own choice overrides it until it disappears from the grid.
- **Filters**: `matchesFilter(filter, line)`: All matches everything, Live matches OPEN, Waiting REQUESTED, Possessed POSSESSED; empty cells never match a non-All filter (dimmed). `matchesSearch(q, jack)` is a case-insensitive substring match on name, id and tags. `searchBay` keeps the columns and rows that match; when only one side matches anything the other side is kept whole (typing a team keeps every caller); when neither matches nothing is left ("Nobody answers to that name.").
- **Roving**: `moveFocus(pos, key, rows, cols, skip)` moves one cell with the arrow keys, Home and End to the ends of the row, and skips self cells. Wrapping is off.
- **Cost line**: "21.67 of 24 bits left · each reply spends 2.32" from `trimBits(bitsLeft)`, `trimBits(budgetBits)` and `costBits(allowedAnswers.length)`.

## Page and panel behaviour

- The page keeps the polls it has today (`/api/settings` every 30 s for sealed terms, `/api/calls` for last calls and activity) and the `?request=<jack>` sheet.
- `selected` is a cell key held in page state. Approving or declining a request calls the same API and `refresh()`; the approved line then appears in the same cell and the panel switches to the line mode. A declined request leaves an empty cell.
- The request panel renders `request-card` only for the selected cell, so exactly one `request-card` exists at a time, which the e2e flow needs.
- A request the viewer cannot decide shows the line mode with the stamp "Awaiting owner" and no actions.
- **Empty jack, who may patch**: if the viewer is Admin or owns the target jack, the form opens the line for the row's caller. Otherwise the viewer can only ask as themself, so the form is offered only on the viewer's own row; on another caller's row the panel says "Only Ben or FinOps's owner can patch this line." and shows no form. The form's `fixedFrom` and `fixedTo` lock From and To.
- Mobile: the cabinet scrolls horizontally (`overflow-x: auto`, `min-width` from the column count) and the side panel wraps below under 900 px.

## Other pages

- `PageHeader` takes `eyebrow`, `title` and `intro` (at most 16 words, checked by a test). Actions stay as an optional slot (Audit log seal).
- Settings: `Section` components for The model, Sealed subjects, When the answer is no and Demo controls; `<details><summary>Advanced</summary>` holds Vaults and, in local mode, the Slack mapping. The dial reads "Local model", "Hosted model", "No model" with the provider id in `text-faint`-sized muted text. `ModelSection` keeps `provider` and `model-names` test ids and is the only place where provider or model names are printed, so the leak test excepts exactly those elements.
- Plug in an agent: `Builder` keeps its state and outputs; a `step` index decides which `Step` renders. The rail is a list of buttons with `aria-current="step"` and a done mark; Back and Next sit below the step. The preview column stays sticky on the right.
- Secrets: `narrowed-by` reads `Ben · 1.58 bits · 08:33` (name, bits, time; the line name is dropped).
- Audit log: `ChainBadge` becomes 96 px with the check button beside it on the same row as the title; filters and CSV on one line.

## Decisions on points the spec leaves open

- **"At most one sentence"**: the Switchboard sentence is given verbatim by the spec and holds two short sentences (15 words). The page-pattern test therefore checks one line of at most 16 words, not the punctuation.
- **Mobile menu**: under 820 px the side menu is one compact band (wordmark and Plug in an agent, a scrolling row of links, Viewing as) so the patch bay starts near the top of a 390 px screen.

- **Viewer row for non-people**: only a viewer of kind `person` gets an own row. Teams answer, they do not ask.
- **Closed lines**: they keep a `line-row` with the word Closed and an empty socket, so the status words in the spec stay reachable; the panel shows the line with no actions.
- **Several lines on one pair**: one cell per pair, showing the live-most line.
- **`lib/board.ts` survivors**: the line meters and cost note keep using `costBits`, `COLOR`, `WORD`; everything about slots and cords goes.
- **Provider and model names on Settings**: printed in muted small text by `ModelSection`, as the spec allows for the provider id; the leak test names those two elements as the exception.
- **Atmosphere**: static grain means no `animation`; the fog keeps one `sp-fog` drift of 30 s.

## Accessibility and motion

Every animation is a plain CSS class and one `prefers-reduced-motion: reduce` block turns all of them off. Cells are real buttons with full aria-labels and `aria-pressed` for the selected one; the grid is `role="grid"` free (a plain table-like layout of buttons) to keep announcements short, with `role="group"` and an accessible name "The patch bay". The focus ring is ecto, 2 px, 3 px offset; the selected ring is inside the button. Dimmed cells stay focusable.
