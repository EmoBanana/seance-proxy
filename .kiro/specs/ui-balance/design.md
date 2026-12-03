# Design: ui-balance (spec 8)

## Restored from `0a1190a`
`atmosphere.tsx` (orbs), `.atm-*` and animation CSS, `components/switchboard/board.tsx` and `panel-toolbar.tsx` (panel tabs only), `lib/board.ts` geometry, `components/calls/line-meters.tsx` (trimmed). `how-to-read`, `directory`, `patch-card`, `requests-card`, `request-banner` stay deleted.

## Modules
- `lib/board.ts`: keeps the shared status helpers and gains the geometry (`slotX`, `cordPath`, `layoutBoard`, `placeTags`, `bezierPoint`, `cordStyle`, `panelsOf`, `callerDim`). New: `orderCallers` sorts by barycentre (mean slot x of the agents a caller rings, ties latest activity first); `focusAgent` picks the default focus; `bestLineOf` picks the line a plate click selects; `cordStyle` takes `focused` and returns the dimmed look (opacity .35, shade .25, no filter, live current .3).
- `lib/patchbay.ts`: unchanged logic. `lineOfPair` feeds the whitelist.
- `components/switchboard/board.tsx`: the Cords view. Agent plates are buttons (`aria-pressed`). Tags are buttons for the focused agent's cords only (`line-tag`), rotation at most 2°.
- `components/switchboard/cabinet.tsx`: the walnut cabinet: plate, legend, Board view toggle, panel tabs, and either the Board or the PatchBay.
- `components/switchboard/whitelist.tsx`: the right card.
- `components/patchbay/side-panel.tsx`: becomes a card without sticky.
- `app/(exchange)/lines/page.tsx`: state is `picked` (a line key), `focus` (agent id) and `view`. Selecting a line sets the focus to its agent. The view toggle keeps both.
- `components/shell/nav.tsx`: groups, lamps, spooky label and hint; `side-menu.tsx` and `wordmark.tsx` slimmed to 216px.
- `components/page-header.tsx`: breathing h1, `red` option.

## Selection model
`picked` is a pair key `from|to` (as in the patch bay), so the grid and the board share it. The board looks the line up with `lineOfPair`. Focus: `focus ?? agent of the selection ?? default`. Clicking a plate sets focus and the best line of that agent for the viewer: a waiting request, a familiar approval, the most recently active line, none.

## Risks
Tag overlap and ghost text: tags are placed with the obstacle boxes of plates and sockets; the ghost text sits at x 905, y 229 and is checked in screenshots. Two `line-row`s for one line are avoided because only the whitelist renders them.
