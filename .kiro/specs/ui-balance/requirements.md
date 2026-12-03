# Requirements: ui-balance (spec 8)

Spec 7 made the site too plain. This spec brings back the look of spec 6 (`ui-exchange`, commit `0a1190a`): the cord board, the spooky names and the atmosphere, while keeping spec 7's rules on words. Frontend only. Targets: `mockup-balance.html` (side menu, Switchboard), `mockups-1-nav-switchboard-scale.html` (spec 6 menu and board), `mockups-patch-bay.html` (the grid, kept as a second view).

## R1 Non-negotiables
1. `e2e/attack-path.spec.ts` and `e2e/landing.spec.ts` pass unchanged. `/lines` has exactly one `line-row` per line.
2. Link names contain "Switchboard", "Live calls", "Secrets", "Quarantine", "Audit log" (case-insensitive substring). No other link on any page contains those words.
3. Every API call, polling, the viewer switch and its defaults, all other test ids, WCAG AA, keyboard use, `prefers-reduced-motion` and "no third-party requests" are kept.
4. Spec 7's copy rules stay: no banner, mode badge or status lamps; no Gemma, Gemini, Ollama, "sandbox", "sample files", Slack-transport or Kiro copy; at most one sentence of 16 words or fewer under each h1; no explainer plates, no directory, no house-list paragraph.
5. `core/`, `vaults/`, `data/`, `prompts/`, `submission/`, `seance-familiar/` and the server are untouched.

## R2 Atmosphere and motion
Spec 6 values return: four rising orbs, vignette .6, fog ecto .12 / parchment .08 with 22px blur, grain .07 with the `sp-grain` jitter, keyframes and classes `sp-current`, `sp-breathe`, `sp-breathe-red`, `sp-haunt`, `sp-orb`, `sp-grain`. h1s breathe (Quarantine red). Quarantine tombstones haunt. `lib/contrast.test.ts` expects fog .08/.12 and grain .07 and its AA checks pass.

## R3 Side menu
216px wide, padding 22px 14px 18px. Wordmark (32px logo, "Séance Proxy" Limelight 21px, tagline "The Midnight Exchange"), a 44px full-width "Plug in an agent" button, three engraved groups (The exchange, Below ground, Back office). Each link has an 8px lamp, a spooky label and a plain hint; its accessible name is "<label> <hint>". Badges are round count pills (`badge-waiting`, `badge-possessed`). Active link: `#2B1B12`, gilt, inset 1px `#6B4A2B`, ecto glow. Bottom: only "Viewing as". Under 820px the compact top bar stays and group labels and hints are `sr-only`.

## R4 Page headers
Eyebrow "<spooky name> · <plain name>" on every page, "Plug in an agent" on the builder. h1 titles unchanged. The Switchboard sentence: "Each cord is a whitelisted line: one caller, one agent, a few allowed replies."

## R5 Switchboard
Header, attention pill, a full-width cabinet (plate, cord legend with counts, `Board view` toggle Cords | Grid), and below it two cards: the line panel and the whitelist.
1. Cords view: the spec 6 board with a single focused agent (default from the default selection, then most waiting or possessed lines, then the first agent), tags only on the focused agent's cords, dimmed other cords, callers in barycentre order, shorter words.
2. Grid view: the patch bay, cells `bay-cell`, selection also sets the focus.
3. Line panel: the current side panel content in a card, not sticky.
4. Whitelist: "Who may ring <agent>", one `line-row` per caller line with `status-chip` and a bits meter, plus "+ Whitelist a caller".

## R6 Other pages
Live calls gets "Line meters" back (no intro, no note, no Owner receipts) beside the feed; slip rotation ±0.5°. Quarantine: haunting tombstones, red breathing h1, no side panel. Other pages keep spec 7 content.

## R7 Tests and finish
Unit tests for each item above, e2e green, typecheck, test, test:leak, test:vercel, check:pii, build green on Node 22. Viewport screenshots on the orphan branch `screenshots/ui-balance` and a PR into main.
