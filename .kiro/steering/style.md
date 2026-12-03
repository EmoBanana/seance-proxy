---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.tsx", "app/**/*.css", "components/**/*.tsx"]
---

# Visual style: The Midnight Exchange, in balance

A 1920s walnut-and-brass telephone switchboard brought back to life with ectoplasm. Agents are jacks, whitelisted lines are lit jacks on a patch bay. Clarity first, haunting second: spooky touches are purposeful and never block reading. Dark theme only. Spec 8 (`ui-balance`) brings back the cord board, the spooky names and the atmosphere of spec 6, with spec 7's short copy.

## Tokens (Tailwind v4 `@theme` in `app/globals.css`)
- Surfaces: soot `#0C0A09` (page), nav `#110B08`, card `#1B110B`, walnut `#2A1A11` (cabinets, with a 2px grain stripe), board face `#160E09`, row `#2A1A11`.
- Lines: `#3A2619`, strong `#4A3121`, brass edge `#6B4A2B`. Brass `#C9A45C`, light `#D9B26A`, gilt `#F4D58D`.
- Text: parchment `#EDE3CC`, body `#D8CCB2`, muted `#B5A88E`, faint `#8F7E62` (13px+ labels on `#110B08` only).
- Status: live/ecto `#8BFFCB`, waiting/amber `#FFB547`, possessed `#FF5A6A` (strokes; text `#FF8A95`), dead `#6B6F7A` (strokes only, never text).
- Inks on parchment: green `#0B5E41`, amber `#8A4B00`, red `#A3201A`, brown `#5A3E28`.
- Fonts, all self-hosted with `@fontsource`: Limelight (h1, panel titles), Cormorant SC 500/700 (engraved labels, eyebrows, nameplates), Special Elite (questions, answer values, stamps, slips), Inter 400-700 (everything else). No third-party requests at run time.

## The page pattern
Every page has, in this order: an **eyebrow** "<spooky name> · <plain name>" (Switchboard · who rings whom, The Line · live calls, The Vault · secrets, The Crypt · quarantine, The Ledger · audit log, The Desk · settings; the builder says "Plug in an agent"), the **h1** with its spooky title, which breathes (`sp-breathe`, red `sp-breathe-red` on The Crypt), **at most one sentence** of 16 words or fewer, then **one main panel** and **at most one side panel**. No other intro text and no explainer plates. Buttons and labels use plain words ("Plug in an agent", "Whitelist a caller", "Approve").

## No stack or environment copy
Nothing the user reads names the model vendor or runtime (Gemma, Gemini, Ollama), the environment ("sandbox", "sample files", "hosted demo"), the transport ("as it would arrive from Slack") or the toolchain ("Built with Kiro"). There is no banner, mode badge or status lamp for any of it. The model and its status live only on Settings, where the dial reads "Local model", "Hosted model" or "No model" and the provider id may appear in small muted text (`data-provider-id`). Keys: "Keys are never shown or entered here." `components/pages-copy.test.tsx` checks every page.

## Buttons
Pill shaped, at least 44px high. Primary brass `#D9B26A` on `#1B110B`; secondary 1px brass outline with gilt text; approve ecto fill with soot text; danger 1px red outline with `#FF8A95` text; paper (on parchment) brown outline.

## Side menu
216px wide, padding 22px 14px 18px, nav `#110B08`. Wordmark (32px logo, "Séance Proxy" in Limelight 21px, tagline "The Midnight Exchange" in Cormorant SC 700 12px muted), a 44px full-width "Plug in an agent" button, then three groups with engraved labels (12px, letter-spacing .22em, faint): The exchange (Switchboard / who rings whom, The Line / live calls), Below ground (The Vault / secrets, The Crypt / quarantine, The Ledger / audit log), Back office (The Desk / settings). Each link: an 8px lamp (ecto with glow when active, `#5A4635` otherwise, no icons), the spooky label (Cormorant SC 700, 17px) and the plain hint (Inter 12px, muted, lowercase). The accessible name is "<label> <hint>". Badges are round count pills, number only (amber waiting, red possessed). Active: `#2B1B12`, gilt, inset 1px `#6B4A2B`, soft ecto glow. Bottom: only "Viewing as", above a thin top border. Under 820px the compact top bar stays and group labels and hints become `sr-only`.

## Atmosphere (`components/shell/atmosphere.tsx`, once in the shell and once on the landing page)
Fixed, full screen, `aria-hidden`, `pointer-events: none`, above content: a vignette (.6), a fog band (ecto .12, parchment .08, blur 22px, 26s drift), film grain at .07 with the `sp-grain` jitter, and four rising orbs (`sp-orb`). h1s breathe, Crypt tombstones haunt (`sp-haunt`), live cords carry a spirit current (`sp-current`). `lib/contrast.test.ts` blends the alphas into the palette.

## The Switchboard (`/lines`)
Header, the attention pill, then the **cabinet** (full width, walnut): the plate "The Midnight Exchange · Board No. 1" (or "Panel · <name>" with panel tabs), the cord legend with counts (Live, Waiting, Possessed, Dead) and a `Board view` toggle **Cords** | **Grid**. Under it two cards side by side (wrap under 760px): the line panel (flex 3, min 380px) and the whitelist "Who may ring <agent>" (flex 2, min 300px).
- **Cords** (`components/switchboard/board.tsx`, `lib/board.ts`): a 1100 x 460 board face with cobwebs, screws, engraved labels and the ghost text. Agents on top (nameplate button, socket), callers at the bottom in barycentre order (max 5, then "+N more", which opens Grid). Focus is always one agent (glowing ecto plate, `aria-pressed`); its cords are full colour with glow and carry luggage tags (at most ±2°, buttons that select the line, 3px status ring when selected). Other cords are dimmed (.35, no glow), callers without a cord to the focus sit at 55%, other plates at 75%.
- **Grid** (`components/patchbay`): the patch bay as a second view; cells are `bay-cell` (no `line-row`, no `status-chip`), selecting one sets the focus to its column.
- The whitelist rows are the only `line-row` and `status-chip` of each line.
- Test ids: `line-row`, `bay-cell`, `empty-jack`, `status-chip`, `request-card`, `line-tag`, `cord`, `board-face`.

## Slips and stamps
A call is a telegram slip: parchment, scorched edges, alternate rotation of at most ±0.3 degrees, the question in Special Elite, the decision as a rubber stamp (3px double border, -3 degrees, ink by tone: delivered green, refusals amber, possessed and dead red, sealed brown). The ledger is a parchment `<table>` with a red margin line.

## Motion
Lamps flicker when something is waiting (slowly) or ringing (fast). The atmosphere, breathing h1s, spirit currents and haunting tombstones are on, the Quarantine candles burn, slips materialise. Every animation is a plain CSS class and one `prefers-reduced-motion: reduce` block turns all animations and transitions off.

## Accessibility
WCAG AA for all text, full keyboard use, a 2px ecto focus ring, 44px targets (the 40px jacks sit in 52px cells).
