# Design: ui-compact (spec 9)

## Where the tokens live
`app/globals.css` holds `.eyebrow`, `.page-title`, `.plate`, `.stamp`, `.panel-card`. `components/ui/*` (Button 36px, Input / Select 36px, Card 14px 16px, Table 12px cells), `components/shell/*` (main column, 200px side menu), `components/page-header.tsx` carry the rest. Pages only override where the spec names a different size.

## Switchboard layout
`app/(exchange)/lines/page.tsx` renders `<div class="@container"><div class="flex flex-wrap gap-3.5">` with `Cabinet` (`flex-[999_1_640px] min-w-0`) and `<div data-testid="switchboard-rail" class="sticky top-4 flex-[1_1_320px] @min-[974px]:max-w-[360px]">` holding `SidePanel` and `Whitelist`. The container query on the split row measures the main column, so the rail loses `max-width` exactly when it wraps (640 + 14 + 320 = 974). The Grid view is rendered inside the same `Cabinet`, so the layout is shared.

## Tag placement in pixels
`lib/board.ts` gains `PX` (118 × 36 nameplate, 36 × 36 socket, 112 × 26 tag), `boxSizes(faceWidth)` (`u = 1100 / faceWidth`) and optional arguments: `layoutBoard(agents, lines, activity, sizes)` builds obstacles from `sizes`; `placeTags(cords, obstacles, tag)` uses the tag box. Without a width (first render, jsdom) `boxSizes` returns the old fixed boxes, so earlier behaviour and tests are unchanged. `useFaceWidth()` in `components/switchboard/board.tsx` reads the face with a `ResizeObserver` and rounds the width to whole pixels so the layout only recomputes on real changes.

## Chips
`Chip.label` is new. `ChipButton` in `composer.tsx` renders the label, number badge and initial, sets `title` to the question and `aria-label` to "<Ana|Ben>: <label> (<question>)", and takes a ✓ plus `opacity-70` once the id is in the session's `rung` set (component state).

## Vault grid
The Vault list sits in an `@container`: `@min-[720px]:grid-cols-2 @min-[1280px]:grid-cols-3`, following the main column width and not the viewport.

## Risks
Container queries need Tailwind 4 (already in use). Tags at the narrowest face (620px) get larger viewBox boxes, so some tags may find no free slot; they are left out as before and the line stays reachable from the whitelist.
