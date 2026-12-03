# Design Document

## Overview

A visual and navigational rebuild of the web app on top of the same API client, context and pollers from spec `ui`. Pure logic goes to `lib/` (board geometry, panels, tags, focus, cord styles, builder, policy schema) with unit tests; presentation goes to `components/` and takes plain props. Visual values (colours, fonts, shadows, animations, copy) come from the mockups, translated to Tailwind v4 tokens and a few global CSS classes; the mockups' template syntax is not copied.

```mermaid
flowchart TD
  ROOT[app/layout.tsx: fonts, SeanceProvider] --> SITE["app/(site)/page.tsx: Welcome + Atmosphere"]
  ROOT --> EX["app/(exchange)/layout.tsx: Shell"]
  EX --> SIDE[SideMenu: wordmark, Plug in, Nav, status, viewer]
  EX --> PAGES[lines, calls, secrets, quarantine, audit, settings, agents/new]
  PAGES --> BOARD[components/switchboard]
  BOARD --> LIB[lib/board.ts: slots, panels, tags, focus, cord style]
```

## Files

| Path | Responsibility |
|---|---|
| `app/globals.css` | `@theme` tokens, `@fontsource` imports, global keyframes and classes (`sp-*`), reduced-motion block |
| `app/layout.tsx` | root layout: html, body, `SeanceProvider` |
| `app/(site)/page.tsx` | Welcome page at `/` |
| `app/(exchange)/layout.tsx` | wraps children in `Shell` |
| `app/(exchange)/{lines,calls,secrets,quarantine,audit,settings,agents/new}/page.tsx` | the pages |
| `components/shell/{atmosphere,shell,side-menu,nav,sandbox-banner,model-chip,status-chips,viewer-switch}.tsx` | shell; `top-bar.tsx` is removed |
| `components/ui/*` | primitives restyled with the new tokens (button variants: primary, secondary, approve, danger, ghost) |
| `components/switchboard/*` | `Board`, `Nameplate`, `Socket`, `Cords`, `Tag`, `PanelToolbar`, `PatchCard`, `RequestsCard`, `RequestBanner`, `Directory`, `HowToRead` |
| `components/calls/*` | composer, slips, line meters |
| `components/{secrets,quarantine,audit,settings}/*` | restyled sections |
| `components/builder/*` | the plug-in builder |
| `components/landing/*` | the Welcome sections |
| `lib/board.ts` | slot maths, overflow folding, panel grouping and splitting, cord path, cord style, tag placement, focus, default focus, lamp status |
| `lib/policy-schema.ts` | browser-safe copy of the vault-policy schema |
| `lib/builder.ts` | builder state to `vault-policy.json` and the `people.json` entry; samples |
| `lib/contrast.ts` | unchanged |

Removed: `components/lines/seance-table.tsx`, `components/calls/candles.tsx`, `lib/table-geometry.ts`, `components/shell/top-bar.tsx`, `components/lines/line-panel.tsx` (replaced by the patch card).

## Board geometry (`lib/board.ts`)

- `slotX(k, slots) = slots <= 1 ? 550 : 100 + k * 900 / (slots - 1)`.
- Jack row: nameplate centre y=62, socket y=128. Caller row: socket y=330, nameplate y=392. HTML parts are positioned in percent of 1100 x 460.
- `panelsOf(agents)`: six or fewer agents give one panel, no tabs. Otherwise group by `jack.panel`, else by kind, then chunk panels above six into "Name I", "Name II" (Roman numerals).
- `callersOf(lines)`: unique `from` of the drawn lines on the panel ordered by latest activity (latest call `updatedAt` for that caller on the panel, else `approvedAt`, else line order); the first five are shown, the rest are `hidden`. Hidden callers have a brass dotted trunk cord per jack and no tags.
- `cordPath(fx, tx)`; `cordStyle(status, { selected, focused, dimmed })` returns stroke, width, dash, filter, animation, current overlay and opacity.
- `placeTags(cords, obstacles)`: for each cord in order, the first `t` of `[.25, .35, .5, .65, .75]` whose 120 x 34 box (centred on the Bezier point) overlaps no earlier tag box and no obstacle (nameplate 150 x 46, jack and caller sockets 46 x 46, spare plates, overflow jack). None fitting means no tag.
- Focus: `focus === null` means nothing is dimmed. With a focused jack, its cords are full opacity with tags and currents, the others 20% without tags, callers without a cord to it 55%. `defaultFocus(panelCords, lines)` returns the jack with the most waiting + possessed lines (ties: most lines, then first) when a panel draws more than 8 cords, else `null`.
- `lampOf(jack)`: possessed when any of its lines is possessed, else waiting when a request or approval waits for it, else live.

## Patch card

`costNote(line)`: `n = allowedAnswers.length`, `cost = log2(n)`, `more = floor(bitsLeft / cost)`. Open: "Each reply spends log₂ n = c bits, so m more replies before it hangs up." Requested: "Each reply will spend log₂ n = c bits, so m replies once the line opens." Possessed: "Quarantined. Nothing travels on this line until an owner releases it from the crypt." The latest call comes from the same `/api/calls` poll the Live calls page uses.

## Decisions on points the spec leaves open

- **Dead and Closed in the patch card**: Dead shows the cost note as Open does; Closed lines are not drawn and not selectable from the board, only from the directory (which shows them).
- **Stamp ink by decision**: delivered, repeat and already-known are green; sealed is brown; possessed, dead and closed are red; every other refusal or waiting state is amber.
- **Candle rows and the séance table** are removed (the spec replaces them); the composer keeps its `onWaiting` hook, which now lights the "Calling as" lamp.
- **"Send" becomes "Ring the line"**; its test is updated.
- **Builder extras**: sealed subjects and starting lines have no field in `vault-policy.json`, so the preview also offers copyable `sealed.json` and `lines.json` entries. Quote templates are not creatable, only kept and edited when a sample or an opened file contains them.
- **Client schema**: `server/vault/policy.ts` imports `node:fs`, so it cannot be imported in the browser. `lib/policy-schema.ts` copies the schema (using `core/types`, which is pure) and a test checks it accepts and rejects the same documents as the server schema.

## Accessibility and motion

All animations are plain CSS classes in `globals.css`; one `prefers-reduced-motion: reduce` block sets `animation: none !important` and `transition: none !important`. The atmosphere is `aria-hidden` and `pointer-events: none`. Tags, nameplates, tabs and spare plates are buttons or links reachable by Tab; Esc clears the board focus; the focus ring is ecto, 2 px.
