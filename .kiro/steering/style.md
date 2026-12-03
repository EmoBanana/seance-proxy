---
inclusion: fileMatch
fileMatchPattern: ["app/**/*.tsx", "app/**/*.css", "components/**/*.tsx"]
---

# Visual style: The Midnight Exchange, decluttered

A 1920s walnut-and-brass telephone switchboard brought back to life with ectoplasm. Agents are jacks, whitelisted lines are lit jacks on a patch bay. Clarity first, haunting second: spooky touches are purposeful and never block reading. Dark theme only. Spec 7 (`ui-declutter`) keeps the look and removes everything that is not needed.

## Tokens (Tailwind v4 `@theme` in `app/globals.css`)
- Surfaces: soot `#0C0A09` (page), nav `#110B08`, card `#1B110B`, walnut `#2A1A11` (cabinets, with a 2px grain stripe), board face `#160E09`, row `#2A1A11`.
- Lines: `#3A2619`, strong `#4A3121`, brass edge `#6B4A2B`. Brass `#C9A45C`, light `#D9B26A`, gilt `#F4D58D`.
- Text: parchment `#EDE3CC`, body `#D8CCB2`, muted `#B5A88E`, faint `#8F7E62` (13px+ labels on `#110B08` only).
- Status: live/ecto `#8BFFCB`, waiting/amber `#FFB547`, possessed `#FF5A6A` (strokes; text `#FF8A95`), dead `#6B6F7A` (strokes only, never text).
- Inks on parchment: green `#0B5E41`, amber `#8A4B00`, red `#A3201A`, brown `#5A3E28`.
- Fonts, all self-hosted with `@fontsource`: Limelight (h1, panel titles), Cormorant SC 500/700 (engraved labels, eyebrows, nameplates), Special Elite (questions, answer values, stamps, slips), Inter 400-700 (everything else). No third-party requests at run time.

## The page pattern
Every page has, in this order: an **eyebrow** that is the plain page name (Switchboard, Live calls, Secrets, Quarantine, Audit log, Settings, Plug in an agent), the **h1** with its spooky title, **at most one sentence** of 16 words or fewer, then **one main panel** and **at most one side panel**. No other intro text, no explainer plates, no "Plain · Spooky" eyebrows. Buttons and labels use plain words ("Plug in an agent", "Whitelist a caller", "Approve").

## No stack or environment copy
Nothing the user reads names the model vendor or runtime (Gemma, Gemini, Ollama), the environment ("sandbox", "sample files", "hosted demo"), the transport ("as it would arrive from Slack") or the toolchain ("Built with Kiro"). There is no banner, mode badge or status lamp for any of it. The model and its status live only on Settings, where the dial reads "Local model", "Hosted model" or "No model" and the provider id may appear in small muted text (`data-provider-id`). Keys: "Keys are never shown or entered here." `components/pages-copy.test.tsx` checks every page.

## Buttons
Pill shaped, at least 44px high. Primary brass `#D9B26A` on `#1B110B`; secondary 1px brass outline with gilt text; approve ecto fill with soot text; danger 1px red outline with `#FF8A95` text; paper (on parchment) brown outline.

## Side menu
Wordmark (logo and "Séance Proxy", no tagline), the "Plug in an agent" button, then six links with lucide icons and plain labels: Switchboard (LayoutGrid), Live calls (Phone), Secrets (KeyRound), Quarantine (Skull), Audit log (ScrollText), Settings (Settings). No hints, no group labels. Badges: requests waiting on Switchboard, possessed count on Quarantine. At the bottom only "Viewing as".

## Atmosphere (`components/shell/atmosphere.tsx`, once in the shell and once on the landing page)
Fixed, full screen, `aria-hidden`, `pointer-events: none`, above content: a vignette, a static-edged fog band (ecto 7%, parchment 5%, blur 26px, one slow 30s drift) and static film grain at 5%. No orbs, no grain jitter, no breathing h1, no cobwebs, ghost text or screws. None of it may push text below AA; `lib/contrast.test.ts` blends the alphas into the palette.

## The patch bay (`components/patchbay`, `lib/patchbay.ts`)
The Switchboard is a grid in a walnut cabinet with the plate "The patch bay". Columns are answering jacks (brass nameplates: lamp, name, "Vault" or "Familiar"; a group header row when jacks carry `panel`; a last "+ Plug in" header); rows are callers that have a line, plus the viewer's own jack (nameplates: lamp, name, "3 lines · 2 live"; a last "+ Whitelist a caller" row). Each intersection is a 40px brass jack button, ring `radial-gradient(circle, #050302 0 30%, #6E5129 33%, #E7C77E 50%, #8A6A35 68%, #3B2716 72%)`, with a core by status: open filled ecto 16px with glow, requested amber 3px ring that flickers, possessed red 18px with ×, dead slate 10px, closed or no line an empty socket. Colours also differ in shape. One cell is selected (inset 2px `#F4D58D` ring, gilt borders on its headers); roving tabindex, arrow keys move, Enter or Space selects. Above 6 jacks or 6 callers: the grid scrolls inside the cabinet (max 70vh) with sticky header row and first column, a "Ring for…" search and the chips All, Live, Waiting, Possessed (non-matching cells at 25%). A sticky side panel describes the selected cell: a request to decide, a familiar approval, the line, or an empty jack with the inline form. Test ids: `line-row`, `empty-jack`, `status-chip` (visually hidden), `request-card`.

## Slips and stamps
A call is a telegram slip: parchment, scorched edges, alternate rotation of at most ±0.3 degrees, the question in Special Elite, the decision as a rubber stamp (3px double border, -3 degrees, ink by tone: delivered green, refusals amber, possessed and dead red, sealed brown). The ledger is a parchment `<table>` with a red margin line.

## Motion
Fewer animations. Lamps flicker only when something is waiting (slowly) or ringing (fast). Kept: the Quarantine candles, the slip materialising, the fog drift. Every animation is a plain CSS class and one `prefers-reduced-motion: reduce` block turns all animations and transitions off.

## Accessibility
WCAG AA for all text, full keyboard use, a 2px ecto focus ring, 44px targets (the 40px jacks sit in 52px cells).
