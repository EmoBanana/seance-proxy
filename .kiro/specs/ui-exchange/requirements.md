# Requirements Document

## Introduction

"The Midnight Exchange" rebuilds the look, navigation and home screen of the web app: a 1920s walnut-and-brass telephone switchboard brought back to life with ectoplasm. Agents are jacks, whitelisted lines are cords. It is a **frontend spec** on top of spec `ui`: every behaviour of that spec stays.

Source: `prompts/spec-6-ui-exchange.md` (the text given with the request) and the approved design-canvas mockups (Main, Scale, Nav, PlugIn, Calls, Vault, Crypt, Ledger, Desk, Welcome). The mockups are the visual reference for layout, inline styles, colours, fonts, copy, animations and interactive states. Their sample data is illustrative: every page is wired to the real API. Where the spec and a mockup disagree, the spec wins (it keeps the real data and the e2e contract). The mockups are not committed.

Ground rules: `core/`, `vaults/`, `data/`, `prompts/`, `submission/` and `seance-familiar/` are not modified. `server/` is touched only to pass the optional `jack.panel` field through `/api/state`. No secret and no `.env` is committed. On Node 22, `npm run typecheck`, `npm test`, `npm run test:leak`, `npm run test:vercel`, `npm run check:pii`, `npm run build` and `npm run test:e2e` stay green; CI runs them with no secrets. Every task, including every test, is required.

### Glossary

- **Exchange**: the app. **Jack**: an agent that answers (vault or familiar). **Cord**: a line between a caller and a jack. **Tag**: the luggage tag on a cord. **Board**: the SVG-and-HTML switchboard face. **Panel**: a group of jacks shown on one board.
- **Slot**: an evenly spaced position along the top (jacks) or bottom (callers) of the board.
- **Focus**: dimming every cord except those of one jack.
- **Plain name first**: eyebrows read "Plain name · spooky name", for example "Switchboard · who may ring whom".
- **Stamp**: the rubber-stamp text on a slip, patch card or ledger row.

## Requirements

### Requirement 1: Non-negotiables

1. THE UI SHALL keep all API calls, the 1.5 s polling, the viewer switch and sandbox behaviour as they are.
2. THE UI SHALL keep every test id, data attribute and text that `e2e/attack-path.spec.ts` and the component tests assert: `call-card` (`data-decision`, `data-value`), `decision-chip` texts, `answer-chip`, `computed-lock` ("computed in code"), `sealed-reply` ("Can neither confirm nor deny."), `[data-reason="FLOOR"|"PROBE"]`, `attack-1` to `attack-5` and `other-*` chips with their texts, the hint "First approve Ana's line: Viewing as → FinOps", "The switchboard is quiet.", `sandbox-banner`, `model-chip` ("Rules" with no provider), `slack-chip` (absent in sandbox), the "Viewing as" combobox and its option labels, `request-card` with "Ana → FinOps · budget · YES/NO · 4 bits a week" and an "Approve" button, `line-row` with `status-chip` texts (Open, Pending approval, Dead, Possessed, Closed), `secret-card`, `revealed-text` (exact sentence), `narrowed-by`, `quarantine-card` texts and reasons, `chain-badge` ("Chain verified" / "Chain broken"), the "Evidence" column header, `evidence-cell`, and the "Request access" and "Request a line" links.
3. THE only e2e change SHALL be that the nav link to the lines page is named "Switchboard" (it was "Lines"), plus one new smoke test for the landing page.
4. THE UI SHALL meet WCAG AA for all text (the contrast test is updated to the new palette), work fully by keyboard, show a visible focus ring, and turn every animation off under `prefers-reduced-motion`.
5. THE UI SHALL make no runtime request to a third party: fonts are self-hosted with `@fontsource`.

### Requirement 2: Tokens, fonts and buttons

1. THE theme SHALL define the surface, line, brass, text, status and ink tokens from the spec in `app/globals.css` (Tailwind v4 `@theme`) and drop the old palette. Dead slate `#6B6F7A` is for strokes only, never text. Faint `#8F7E62` is for 13 px and larger labels on `#110B08` only.
2. THE fonts SHALL be Limelight (display), Cormorant SC 500/700 (engraved labels), Special Elite (typewriter) and Inter 400 to 700 (everything else). `@fontsource/cormorant-garamond` is removed.
3. Buttons SHALL be at least 44 px high and pill shaped: primary (brass), secondary (brass outline, gilt text), approve (ecto fill, soot text), danger (red outline, light red text).
4. THE engraved eyebrow SHALL be Cormorant SC 15 px bold, letter-spacing .2em, `#C9A45C`.

### Requirement 3: Atmosphere

1. THE shell and the landing page SHALL each render `Atmosphere` once: fixed, full screen, `aria-hidden`, `pointer-events: none`, above content.
2. IT SHALL draw a vignette, a drifting fog band, film grain (SVG `feTurbulence`, 7% opacity, jittering in 4 steps), four rising spirit orbs, and page h1s SHALL "breathe" (red on Quarantine).
3. NONE of it SHALL push any text below AA (a unit test blends the overlay alphas into the palette).

### Requirement 4: Shell and navigation

1. THE shell SHALL be a 264 px side menu plus a content column (max 1120 px). Below 820 px the menu stacks above the content at full width.
2. THE sandbox banner (same test id and texts) SHALL sit at the top of the content column as an amber-edged brass plate.
3. THE side menu SHALL hold, top to bottom: the wordmark link to `/`; the primary button "Plug in an agent" to `/agents/new`; grouped links (The exchange: Switchboard `/lines` with an amber "n waiting" badge, Live calls `/calls`; Below ground: Secrets `/secrets`, Quarantine `/quarantine` with a red badge of possessed lines, Audit log `/audit`; Back office: Settings `/settings`), each with a lamp, label, hint, `aria-current="page"` when active and a minimum height of 48 px; and a bottom block with status lamps (Spirit model, Slack, Familiar), the "Viewing as" select and the mode badge.
4. THE "n waiting" badge SHALL count the requests the viewer may decide plus the familiar approvals waiting for them.

### Requirement 5: Routes

1. THE app SHALL use route groups: `app/(site)` for the landing page at `/` without a side menu, and `app/(exchange)` with the shell for everything else.
2. THE lines page SHALL live only at `/lines`; every link and `history.replaceState` use `/lines`. THE new page `/agents/new` SHALL exist.

### Requirement 6: Switchboard (`/lines`)

1. THE page SHALL show, in order: the request banner (only when the viewer has something to decide), the header (eyebrow, h1 "Number, please?", intro, buttons "Plug in an agent" and "Whitelist a caller", the plate "How to read the board"), the board, the patch card and requests card, and the directory.
2. THE board SHALL use one SVG coordinate system `0 0 1100 460`. Slots are `x_k = 100 + k * 900 / (slots - 1)` (one slot: 550). Agent slots are the agents on the panel plus one spare plate; caller slots are the shown callers, an overflow jack when needed, and one spare plate.
3. Callers SHALL be the jacks that call on the visible lines, most recently active first, at most five; the rest fold into one jack "+N more" that switches to the list view.
4. Cords SHALL be drawn per line as `M fx 330 C fx 229, tx 229, tx 128`, styled by status (Open ecto with glow and a travelling current; Requested amber dashed flowing; Possessed red and warped, flickering; Dead slate and flat; Closed not drawn); unselected cords at 55% opacity.
5. EACH drawn cord SHALL have a luggage-tag button placed at the first `t` in {0.25, 0.35, 0.5, 0.65, 0.75} whose 120 x 34 box overlaps no earlier tag, nameplate or socket; if none fits the tag is hidden. Tags have `aria-pressed` and a full aria-label.
6. CLICKING a nameplate SHALL focus that jack (its cords at full opacity with tags, other cords at 20% without tags, callers without a cord to it at 55%); clicking again or pressing Esc clears the focus. WHEN a panel draws more than 8 cords, the board SHALL start focused on the jack with the most waiting or possessed lines.
7. WITH six jacks or fewer there SHALL be one board and no tabs. WITH more, jacks are grouped by the optional `panel` field, else by kind ("Team vaults", "Familiars"); a panel of more than six is split into "Name I", "Name II". A toolbar SHALL show tabs, a "Ring for…" search and a Board/List toggle.
8. THE patch card SHALL describe the selected line (default: the most recently active open line), including the log2 cost note, the latest call on that line, and actions by status.
9. THE requests card (`id="requests"`) SHALL list one `request-card` per request the viewer can decide, with today's tighten-only edits, plus familiar approvals for their owner, or "Nobody is waiting at the exchange."
10. THE directory (`id="directory"`) SHALL list per jack a header row (lamp, name, kind, "Answers from", "Sealed here", "Patch a caller") followed by its `line-row`s, then the house-list note and "Edit the house list".
11. `GET /api/state` SHALL pass through the optional `panel` field of a jack. `Jack` gains `panel?: string`.

### Requirement 7: Live calls, Secrets, Quarantine, Audit log, Settings

1. Each page SHALL carry its eyebrow, h1 and intro copy from the spec and keep all behaviour of spec `ui`.
2. Live calls: walnut composer with "Ring the line", chip rows labelled "Try the attack" and "Other questions", a feed "Slips off the wire" of telegram slips with a rubber stamp (keeps `decision-chip`), "Line meters" and "Owner receipts".
3. Secrets: safe-deposit boxes with a gauge (exact `revealed-text`), vault tabs when the viewer owns several vaults, a round wax Reseal button with the existing confirm, "Files in this vault" and "Change what this vault may open".
4. Quarantine: tombstones with the reasons, juror note and narrowing questions, candles, "Release the line", the side panel "How a line gets possessed", and the empty state "The crypt is empty. Every line is behaving."
5. Audit log: round chain seal (keeps `chain-badge`), "Check the chain again", filters, "Export as CSV" (client side), a real `<table>` styled as a parchment ledger with an Evidence column for owners.
6. Settings: the spirit-model dial, house rules (read-only), "When the answer is no", sealed chips, vaults, Slack mapping (local only) and sandbox controls; read-only rules in the sandbox stay as they are.

### Requirement 8: Plug in an agent (`/agents/new`)

1. THE page SHALL be a builder that produces the files an operator commits. It never writes to disk and calls no new API.
2. IT SHALL offer a step rail (Type, Nameplate, Files, Floors, Questions, Sealed, Callers), "Start from a sample" (FinOps, SecOps, DevOps, imported at build time) and "Open a vault-policy.json".
3. A sticky preview SHALL show the nameplate and socket, a summary, "Download vault-policy.json", "Copy the people.json entry" and the save instruction.
4. THE output SHALL validate with a client copy of the vault-policy schema; a unit test passes all three sample policies through it and checks it agrees with the server schema. A floor must be greater than 0 and at most the range.

### Requirement 9: Welcome (`/`)

1. THE landing page SHALL be full bleed with the atmosphere, a top bar with "How it works", "What it won't say", "GitHub" and "Enter the exchange" (`/lines`), and the hero, the three problem cards, the four moves, the six locks and the footer as specified. A smoke test checks that "/" shows "Number, please?" and that "Enter the exchange" leads to `/lines`.

### Requirement 10: Steering and tests

1. `.kiro/steering/style.md` SHALL be rewritten for the Midnight Exchange.
2. Unit tests SHALL cover: slot positions and overflow folding; panel grouping and splitting; tag placement never overlapping; focus dimming; status to cord style; the log2 note; the requests card text; nav groups, badges and `aria-current`; the atmosphere being `aria-hidden`; the builder output validating for each sample.
