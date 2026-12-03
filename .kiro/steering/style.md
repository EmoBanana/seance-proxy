---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.tsx", "app/**/*.css", "components/**/*.tsx"]
---

# Visual style: The Midnight Exchange

A 1920s walnut-and-brass telephone switchboard brought back to life with ectoplasm. Agents are jacks, whitelisted lines are cords. Clarity first, haunting second: spooky touches are purposeful and never block reading. Dark theme only.

## Tokens (Tailwind v4 `@theme` in `app/globals.css`)
- Surfaces: soot `#0C0A09` (page), nav `#110B08`, card `#1B110B`, walnut `#2A1A11` (cabinets, with a 2px grain stripe), board face `#160E09`, row `#2A1A11`.
- Lines: `#3A2619`, strong `#4A3121`, brass edge `#6B4A2B`. Brass `#C9A45C`, light `#D9B26A`, gilt `#F4D58D`.
- Text: parchment `#EDE3CC`, body `#D8CCB2`, muted `#B5A88E`, faint `#8F7E62` (13px+ labels on `#110B08` only).
- Status: live/ecto `#8BFFCB`, waiting/amber `#FFB547`, possessed `#FF5A6A` (strokes; text `#FF8A95`), dead `#6B6F7A` (strokes only, never text).
- Inks on parchment: green `#0B5E41`, amber `#8A4B00`, red `#A3201A`, brown `#5A3E28`.
- Fonts, all self-hosted with `@fontsource`: Limelight (h1, big numbers, step numbers), Cormorant SC 500/700 (engraved labels, eyebrows, nameplates, nav hints), Special Elite (questions, answer values, stamps, slips), Inter 400-700 (everything else). No third-party requests at run time.

## Plain name first
Eyebrows are Cormorant SC 15px bold, letter-spacing .2em, brass, written "Plain name · spooky name": "Switchboard · who may ring whom", "Quarantine · the crypt". Buttons and labels use plain words ("Plug in an agent", "Whitelist a caller", "Approve").

## Buttons
Pill shaped, at least 44px high. Primary brass `#D9B26A` on `#1B110B`; secondary 1px brass outline with gilt text; approve ecto fill with soot text; danger 1px red outline with `#FF8A95` text; paper (on parchment) brown outline.

## Atmosphere (`components/shell/atmosphere.tsx`, once in the shell and once on the landing page)
Fixed, full screen, `aria-hidden`, `pointer-events: none`, above content: vignette, fog band (ecto 12%, parchment 8%, drifting 26s), film grain (`feTurbulence`, 7%, 4 steps every 1.4s) and four rising orbs. Page h1s "breathe" (red on Quarantine). None of it may push text below AA; `lib/contrast.test.ts` blends the alphas into the palette.

## The board (`components/switchboard`, `lib/board.ts`)
One SVG coordinate system `0 0 1100 460`, parts positioned in percent. Slots `x_k = 100 + k * 900 / (slots - 1)`. Jack nameplates y=62, sockets y=128; caller sockets y=330, nameplates y=392. Cords `M fx 330 C fx 229, tx 229, tx 128`: open ecto with glow and a travelling current, requested amber dashed and flowing, possessed red and warped, dead slate and flat, closed not drawn. Luggage tags sit on the curve at the first `t` that overlaps nothing, or are hidden. Click a nameplate to focus its cords, Esc to clear. More than six jacks: panels with tabs, search and a Board/List toggle. At most five callers; the rest fold into "+N more".

## Slips and stamps
A call is a telegram slip: parchment, scorched edges, alternate +/-0.5 degree rotation, the question in Special Elite 18px, the decision as a rubber stamp (3px double border, -3 degrees, ink by tone: delivered green, refusals amber, possessed and dead red, sealed brown). The ledger is a parchment `<table>` with a red margin line.

## Accessibility and motion
WCAG AA for all text, full keyboard use, a 2px ecto focus ring, 44px targets. Every animation is a plain CSS class and one `prefers-reduced-motion: reduce` block turns all animations and transitions off.
