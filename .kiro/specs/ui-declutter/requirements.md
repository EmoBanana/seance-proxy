# Requirements Document

## Introduction

"The patch bay" simplifies the web app that spec `ui-exchange` (already merged) restyled. The Midnight Exchange look stays: walnut, brass, ectoplasm, the same fonts and tokens. The site gets simpler: the cord board on the Switchboard becomes a **patch bay grid**, every page is cut down to one main panel, and all copy that names the stack or the environment is removed. It is a **frontend spec**: every API call, poll and behaviour of specs `ui` and `ui-exchange` stays. Model: Auto. Budget: about 250 credits.

Source: spec 7 (the text given with the request) and three pages of the design canvas (Nav, Main, Scale). The mockups are the visual reference for layout, colours, fonts and states. Their sample data is illustrative; every page is wired to the real API. Where the spec and a mockup disagree, the spec wins. The mockups are not committed.

Ground rules: `core/`, `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` are not modified, and `server/` is not touched. No secret and no `.env` is committed. On Node 22, `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and `npm run test:e2e` stay green; CI runs them with no secrets. Every task, including every test, is required.

### Glossary

- **Jack**: an agent that answers (vault or familiar). **Caller**: a jack that asks. **Line**: a whitelisted route from one caller to one jack.
- **Patch bay**: the grid on the Switchboard. **Column**: an answering jack. **Row**: a caller. **Cell**: one intersection, drawn as a brass jack. **Selected cell**: the one the side panel describes.
- **Panel** (of jacks): the optional `jack.panel` group; the patch bay draws a group header row when jacks carry it.
- **Page pattern**: eyebrow (plain page name), spooky h1, at most one sentence, one main panel, at most one side panel.

## Requirements

### Requirement 1: Non-negotiables

1. THE UI SHALL keep all API calls, the polling, the viewer switch, sandbox behaviour (quotas, read-only settings) and every test id and text that the tests rely on, except the two e2e assertions named in 1.2.
2. THE only e2e change SHALL be the deletion of the two `beforeAll` assertions on the sandbox banner text and on the model chip. Every other step, including the Switchboard flow (`request-card`, Approve, then `line-row` "Ana → FinOps" with `status-chip` "Open"), SHALL pass unchanged.
3. THE UI SHALL meet WCAG AA, work fully by keyboard, honour `prefers-reduced-motion` and make no request to a third party.
4. `core/`, `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` SHALL NOT be modified. `server/` SHALL NOT be modified.

### Requirement 2: Remove everywhere

1. THE sandbox banner, the mode badge ("Sandbox · sample data" and "Local") and the status lamps (model, Slack, familiar) in the side menu SHALL be removed. The model and its status live only on Settings.
2. NO rendered text SHALL name the stack or the environment: Gemma, Gemini, Ollama, "sandbox", "sample files", "as it would arrive from Slack", "Built with Kiro…", "The hosted demo runs in a sandbox…". The API-key paragraph on Settings SHALL become one line: "Keys are never shown or entered here." On Settings the provider dial SHALL read "Local model", "Hosted model" and "No model"; the provider id and model names MAY appear there in small muted text only.
3. THE spirit orbs, the grain jitter, the h1 "breathe" animation, cobwebs, ghost text and screws SHALL be removed. THE atmosphere SHALL keep the vignette, a fainter static-edged fog (ecto 7%, parchment 5%, blur 26px, 30 s drift) and static grain at 5%.
4. LAMPS SHALL flicker only when something is waiting or ringing. THE Quarantine candles stay.

### Requirement 3: Page pattern

1. EVERY page SHALL show: eyebrow equal to the plain page name (Switchboard, Live calls, Secrets, Quarantine, Audit log, Settings, Plug in an agent); the h1 with its spooky title; at most one sentence of at most 16 words under it; one main panel; at most one side panel. No other intro text and no explainer plates.
2. A unit test SHALL check the eyebrow and the sentence length on every page.

### Requirement 4: Side menu

1. THE side menu SHALL hold, top to bottom: the wordmark (logo and "Séance Proxy", no tagline), the "Plug in an agent" button, then six links with lucide icons and plain labels: Switchboard (LayoutGrid), Live calls (Phone), Secrets (KeyRound), Quarantine (Skull), Audit log (ScrollText), Settings (Settings). No hints, no group labels.
2. THE badges SHALL stay: requests waiting for the viewer on Switchboard, possessed count on Quarantine.
3. AT the bottom there SHALL be only the "Viewing as" select with the same options, defaults and accessible name. Link accessible names SHALL be exactly the labels when no badge shows.

### Requirement 5: Switchboard (`/lines`), the patch bay

1. THE header SHALL read: eyebrow "Switchboard", h1 "Number, please?", "Each jack joins one caller to one agent. A lit jack is a whitelisted line.", and the buttons "Plug in an agent" (primary, `/agents/new`) and "Whitelist a caller" (secondary, opens the "Patch a line" sheet).
2. WHEN something waits for the viewer, an attention pill SHALL show an amber lamp, "n waiting for you" and the first item ("Ana asks to ring FinOps"); clicking it selects that cell.
3. THE page SHALL have two columns, wrapping under 900 px: the patch bay cabinet and a sticky side panel.
4. THE cabinet SHALL carry the plate "The patch bay" and a one-line legend: Live (filled ecto dot), Waiting (amber ring), Possessed (red dot with ×), Dead (small slate dot).
5. COLUMNS SHALL be the answering jacks. Column headers are brass nameplates (lamp in the column's worst status, name, "Vault" or "Familiar"); a last header "+ Plug in" links to `/agents/new`. WHEN jacks carry `panel`, a group header row SHALL span the columns of each panel.
6. ROWS SHALL be the callers that have any line, plus the viewer's own jack when the viewer is a person. Row headers are nameplates (lamp, name, "3 lines · 2 live"); a last row "+ Whitelist a caller" opens the sheet.
7. EACH cell SHALL be a 40 px brass jack button with a core by status: OPEN filled ecto 16 px with glow; REQUESTED amber 3 px ring, flickering; POSSESSED red 18 px with "×"; DEAD slate 10 px; CLOSED or no line an empty socket. A call ringing a jack makes its column lamp flicker fast.
8. A cell with a line SHALL have `data-testid="line-row"`, `data-line`, an aria-label like "Ana to FinOps, open, 4 of 4 bits left. Show the line.", visually hidden text "Ana → FinOps" and a visually hidden `status-chip` with today's words (Open, Pending approval, Dead, Possessed, Closed). An empty cell SHALL have `data-testid="empty-jack"` and the label "Patch Ben to SecOps".
9. EXACTLY one cell SHALL be selected. THE default is the first request waiting for the viewer, else the first familiar approval, else the most recently active line. The selected cell has an inset 2px `#F4D58D` ring and its row and column headers have gilt borders. THE grid SHALL use a roving tabindex: one cell in the tab order, arrow keys move, Enter or Space selects.
10. AT SCALE the grid SHALL scroll inside the cabinet (max height 70vh) with a sticky header row and a sticky first column. WHEN there are more than 6 jacks or more than 6 callers, a "Ring for…" search (name or tag) and filter chips All, Live, Waiting, Possessed SHALL appear above the cabinet; the search filters rows and columns, the chips dim non-matching cells to 25%.
11. ON mobile the grid SHALL scroll horizontally and the side panel SHALL drop below it.
12. THE side panel SHALL have four modes:
    - Request: eyebrow "Waiting for you", h2 "Ana asks to ring FinOps", the existing `request-card` with summary line, the reason as a parchment quote, "Ana would hear YES or NO, with 4 bits a week before the line hangs up.", Approve (ecto) and Decline (secondary); the tighten-only controls live in a closed `<details>` "Adjust before approving". After approving, the panel shows the line.
    - Familiar approval: "Ana asks your familiar: “…”", the draft value, Send and Don't answer.
    - Line: eyebrow "The line", h2 "Ana → DevOps", the status stamp, allowed replies as parchment chips, the bits meter with "21.67 of 24 bits left · each reply spends 2.32", "Ask first: Wenn approves every reply" only when on, the last call on a parchment slip, one primary action by status (open: "Listen on the line" to `/calls`; possessed: "Open the crypt" to `/quarantine`) and, for the owner, a text button "Close the line" (or "Release" when possessed).
    - Empty jack: eyebrow "An empty jack", h2 "Patch Ben → SecOps" and the existing new-line form inline and compact with To and From fixed: "Open the line" for the owner, "Request the line" with the reason field for others.
13. THE cord board and its parts, "How to read the board", the request banner, the patch card and requests card pair, the directory, the house-list paragraph, the panel tabs and the Board/List toggle SHALL be deleted, together with the `lib/board.ts` code and tests that no longer apply.

### Requirement 6: Other pages

1. Live calls: one column. The composer (plate "Place a call", Post as, the text box, "Ring the line", the chip rows compact and labelled "Try the attack" and "Other questions", same content and test ids), then the feed. The Line meters column and the Owner receipts box are removed. Slips keep header, question, stamp, answer chip, receipt, computed lock and refusal routes; the "how it was answered" sentence is dropped; rotation is at most ±0.3°.
2. Secrets: only the safe-deposit boxes, two per row. "Files in this vault" is removed. Vault tabs show only when the viewer owns several vaults. "Who narrowed it" items read "Ben · 1.58 bits · 08:33" and keep `narrowed-by`.
3. Quarantine: only the tombstones; "How a line gets possessed" is removed.
4. Audit log: the ledger table; a 96 px seal in the header row; filters and "Export as CSV" on one line.
5. Settings: four sections: The model (dial, names, Test model), Sealed subjects, When the answer is no, Demo controls (no badge, no paragraph). Vaults and the Slack mapping go into a closed `<details>` "Advanced". The House rules section is removed.
6. Plug in an agent: a stepper with one step visible at a time, Back and Next, the 7-step rail showing progress, the preview column on the right. The outputs are unchanged.
7. Welcome: same content; the sandbox note under the buttons is removed and the footer reads "MIT licence · Source on GitHub".

### Requirement 7: Steering and tests

1. `.kiro/steering/style.md` SHALL be updated: the patch bay replaces the cord board; the page pattern; no stack or environment copy; fewer animations.
2. Unit tests SHALL cover: grid rows and columns from state (callers with lines, answering jacks, groups by panel); cell state to look; default selection order; roving focus and arrow keys; filters and search; side panel modes and the request flow; the side menu (six plain links, badges, no status lamps, no banner); the page pattern; and that no rendered text on any page contains "Gemini", "Gemma", "Ollama" or "sandbox" (Settings' provider id and model names excepted).
3. E2E SHALL pass with only the two deletions of 1.2.

### Requirement 8: Review and delivery

1. A production build with `LLM_PROVIDER=rules` SHALL be played with the attack chips, and one PNG per page SHALL be taken at 1440×900 (viewport-sized, not full page) plus the Switchboard at 390 px wide. Each PNG SHALL be looked at and anything unreadable, clipped or crowded fixed.
2. THE PNGs SHALL be committed to the orphan branch `screenshots/ui-declutter`, embedded in the PR description with commit-pinned `?raw=true` URLs, and the PR opened into `main` with `gh api`.
