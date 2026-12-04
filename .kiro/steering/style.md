---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.tsx", "app/**/*.css", "components/**/*.tsx"]
---

# Visual style: The Midnight Exchange, compact

A 1920s walnut-and-brass telephone switchboard brought back to life with ectoplasm. Agents are jacks, whitelisted lines are lit jacks on a patch bay. Clarity first, haunting second: spooky touches are purposeful and never block reading. Dark theme only. Spec 8 (`ui-balance`) brought back the cord board, the spooky names and the atmosphere of spec 6, with spec 7's short copy. Spec 9 (`ui-compact`) makes everything about 20% denser and puts the Switchboard on one screen.

## Density tokens (spec 9)
- Main column: padding 20px top, `clamp(16px, 2.5vw, 32px)` sides, 48px bottom, max-width 1280px, 14px between blocks.
- `.page-title` 40px (30px under 820px), line-height 1.05; welcome h1 `clamp(44px, 6vw, 84px)`. `.eyebrow` 12px, .18em. Intro 14px, body 13-14px, meta 11-12px.
- Card titles Limelight 21px, engraved titles 16px, `.plate` 14px / .12em / 4px 10px.
- Buttons 36px high, 13px bold, padding 0 14px, 14px icons. Selects and inputs 34-36px. Chips 24-28px, 12px. **Click targets are at least 32px high, inline chips 24px.**
- Cards padding 14px 16px, radius 14px, gap 10px. Cabinets padding 12px 14px 14px, radius 16px.

## Tokens (Tailwind v4 `@theme` in `app/globals.css`)
- Surfaces: soot `#0C0A09` (page), nav `#110B08`, card `#1B110B`, walnut `#2A1A11` (cabinets, with a 2px grain stripe), board face `#160E09`, row `#2A1A11`.
- Lines: `#3A2619`, strong `#4A3121`, brass edge `#6B4A2B`. Brass `#C9A45C`, light `#D9B26A`, gilt `#F4D58D`.
- Text: parchment `#EDE3CC`, body `#D8CCB2`, muted `#B5A88E`, faint `#8F7E62` (13px+ labels on `#110B08` only).
- Status: live/ecto `#8BFFCB`, waiting/amber `#FFB547`, possessed `#FF5A6A` (strokes; text `#FF8A95`), dead `#6B6F7A` (strokes only, never text).
- Inks on parchment: green `#0B5E41`, amber `#8A4B00`, red `#A3201A`, brown `#5A3E28`.
- Fonts, all self-hosted with `@fontsource`: Limelight (h1, panel titles), Cormorant SC 500/700 (engraved labels, eyebrows, nameplates), Special Elite (questions, answer values, stamps, slips), Inter 400-700 (everything else). No third-party requests at run time.

## The page pattern
Every page has, in this order: an **eyebrow** "<spooky name> · <plain name>" (Switchboard · who rings whom, The Line · live calls, The Vault · secrets, The Crypt · quarantine, The Ledger · audit log, The Desk · settings; the builder says "Plug in an agent"), the **h1** with its spooky title, which breathes (`sp-breathe`, red `sp-breathe-red` on The Crypt), **at most one sentence** of 16 words or fewer (The Line's, which names Slack, the web and MCP agents, has 18), then **one main panel** and **at most one side panel**. No other intro text and no explainer plates. Buttons and labels use plain words ("Plug in an agent", "Whitelist a caller", "Approve").

## No stack or environment copy
Nothing the user reads names the model vendor or runtime (Gemma, Gemini, Ollama), the environment ("sandbox", "sample files", "hosted demo"), the transport ("as it would arrive from Slack") or the toolchain ("Built with Kiro"). There is no banner, mode badge or status lamp for any of it. The model and its status live only on Settings, where the dial reads "Local model", "Hosted model" or "No model" and the provider id may appear in small muted text (`data-provider-id`). Keys: "Keys are never shown or entered here." `components/pages-copy.test.tsx` checks every page.

## Buttons
Pill shaped, 36px high, 13px bold. Primary brass `#D9B26A` on `#1B110B`; secondary 1px brass outline with gilt text; approve ecto fill with soot text; danger 1px red outline with `#FF8A95` text; paper (on parchment) brown outline.

## Side menu
200px wide, padding 18px 12px 14px, nav `#110B08`. Wordmark (28px logo, "Séance Proxy" in Limelight 18px, tagline "The Midnight Exchange" in Cormorant SC 700 11px muted), a 36px full-width "Plug in an agent" button, then three groups with engraved labels (11px, letter-spacing .22em, faint): The exchange (Switchboard / who rings whom, The Line / live calls), Below ground (The Vault / secrets, The Crypt / quarantine, The Ledger / audit log), Back office (The Desk / settings). Each link: min 38px, an 8px lamp (ecto with glow when active, `#5A4635` otherwise, no icons), the spooky label (Cormorant SC 700, 15px) and the plain hint (Inter 11px, muted, lowercase). The accessible name is "<label> <hint>". Badges are 18px round count pills, number only (amber waiting, red possessed). Active: `#2B1B12`, gilt, inset 1px `#6B4A2B`, soft ecto glow. Bottom: only "Viewing as" (34px select, `aria-describedby` the muted 11px line "See it as someone else."), above a thin top border. Under 820px the compact top bar stays and group labels and hints become `sr-only`.

## Atmosphere (`components/shell/atmosphere.tsx`, once in the shell and once on the landing page)
Fixed, full screen, `aria-hidden`, `pointer-events: none`, above content: a vignette (.6), a fog band (ecto .12, parchment .08, blur 22px, 26s drift), film grain at .07 with the `sp-grain` jitter, and four rising orbs (`sp-orb`). h1s breathe, Crypt tombstones haunt (`sp-haunt`), live cords carry a spirit current (`sp-current`). `lib/contrast.test.ts` blends the alphas into the palette.

## The Switchboard (`/lines`): one screen
Header row (eyebrow, h1, sentence, buttons on the right), the 32px attention pill, then a `flex-wrap` split (gap 14px, inside an `@container`): the **cabinet** (walnut, `flex 999 1 640px`, `min-width: 0`) and the **rail** (`flex 1 1 320px`, `@min-[974px]:max-width: 360px`, `position: sticky; top: 16px`) with the line panel card and under it the whitelist card. Below about 974px the rail wraps under the cabinet and loses `max-width`. Same in Grid view. At 1440 x 900 and 1280 x 800 the Approve button is visible without scrolling.
- Cabinet header on one row: plate "Board No. 1" (or "Panel · <name>"), legend 12px with 24px swatches and counts, `Board view` toggle **Cords** | **Grid** (28px, 12px).
- **Cords** (`components/switchboard/board.tsx`, `lib/board.ts`): a 1100 x 460 face (`min-width: 620px`, no scroll at 1280 x 800) with cobwebs, screws, engraved labels (11px) and the ghost text. Nameplates: name 15px, sub 10.5px, min 34px high; sockets 36px (spare 34px); spare plates 30px. Focus is always one agent (glowing ecto plate, `aria-pressed`); its cords are full colour with glow and carry luggage tags (Special Elite 12px, at most ±2°, buttons that select the line). Other cords are dimmed (.35), callers without a cord to the focus and other plates at 75% (lower would push the 10.5px sub-labels under 4.5:1). Tag boxes follow the rendered size: a `ResizeObserver` measures the face and `boxSizes(width)` converts nameplates 118 x 36, sockets 36 x 36 and tags 112 x 26 px into viewBox units (`u = 1100 / width`) for `placeTags`.
- **Grid** (`components/patchbay`): the patch bay as a second view; cells are `bay-cell` (no `line-row`, no `status-chip`), selecting one sets the focus to its column.
- Line panel: eyebrow 12px, title 21px; the request card keeps the summary and reason slip and has no "would hear" sentence. Whitelist: title 16px, 38px rows with a 2px meter along the bottom edge.
- The whitelist rows are the only `line-row` and `status-chip` of each line.
- Test ids: `line-row`, `bay-cell`, `empty-jack`, `status-chip`, `request-card`, `line-tag`, `cord`, `board-face`, `switchboard-split`, `switchboard-rail`.

## Slips and stamps
A call is a telegram slip: parchment, scorched edges, alternate rotation of at most ±0.3 degrees, the question in Special Elite, the decision as a rubber stamp (3px double border, -3 degrees, ink by tone: delivered green, refusals amber, possessed and dead red, sealed brown). The ledger is a parchment `<table>` with a red margin line.

## Motion
Lamps flicker when something is waiting (slowly) or ringing (fast). The atmosphere, breathing h1s, spirit currents and haunting tombstones are on, the Quarantine candles burn, slips materialise. Every animation is a plain CSS class and one `prefers-reduced-motion: reduce` block turns all animations and transitions off.

## Accessibility
WCAG AA for all text, full keyboard use, a 2px ecto focus ring, 32px minimum targets (24px for inline chips).

## The Line (spec 11, `line-live`)
The Line is the live log of every call. Slips carry a "via Slack" / "via the web" tag. The ask box and the scripted demo live in the "Try it without Slack" drawer (open in sandbox or when Slack is offline; the choice is kept in `sessionStorage` `seance.try-open`). "Ask as" and "Viewing as" come from the jacks in state. Only the guided demo and "More to try" name Ana, Ben or a question in advance.
