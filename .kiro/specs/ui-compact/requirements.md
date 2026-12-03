# Requirements: ui-compact (spec 9)

Spec 8's look stays, but everything is too big: at 1440 × 900 the Switchboard's details sit below the fold. This spec makes the whole app about 20% denser, turns the Switchboard into one screen (board left, details right) and cuts words that repeat what the screen already shows. Frontend only. Targets: `mockup-compact.html` (side menu, Switchboard); `mockup-balance.html` is the previous state.

## R1 Non-negotiables
1. `e2e/attack-path.spec.ts` and `e2e/landing.spec.ts` pass unchanged, including every text they read. Exactly one `line-row` per line.
2. All API calls, polling, the viewer switch, test ids, spec 8 menu names, the cord board behaviour (single focus, tags on the focused agent only, barycentre callers, Cords | Grid), the atmosphere, WCAG AA, keyboard use, visible focus, `prefers-reduced-motion` and "no third-party requests" are kept. Click targets are at least 32px high (24px for inline chips).
3. No stack or environment copy (spec 7). `core/`, `vaults/`, `data/`, `prompts/`, `submission/`, `seance-familiar/` and the server are untouched.
4. typecheck, test, test:leak, test:vercel, check:pii, build and test:e2e stay green on Node 22.

## R2 Density tokens
Main column padding 20px top, `clamp(16px, 2.5vw, 32px)` sides, 48px bottom, max-width 1280px, 14px between blocks. `.page-title` 40px (30px under 820px), line-height 1.05; welcome h1 `clamp(44px, 6vw, 84px)`. `.eyebrow` 12px / .18em. Intro 14px, body 13-14px, meta 11-12px. Card titles Limelight 21px, engraved titles 16px, `.plate` 14px / .12em / 4px 10px. Buttons 36px high, 13px bold, padding 0 14px, 14px icons; selects and inputs 34-36px; chips 24-28px at 12px. Cards padding 14px 16px, radius 14px, gap 10px; cabinets padding 12px 14px 14px, radius 16px.
Side menu: 200px wide, padding 18px 12px 14px, logo 28px, name 18px, tagline 11px, "Plug in an agent" 36px, group labels 11px, links min 38px with a 15px label, 11px hint, 8px lamp, 18px badges. Under "Viewing as" (34px select) the muted line "See it as someone else." is its `aria-describedby`; the accessible name stays "Viewing as".

## R3 Switchboard, one screen
1. Header row with the buttons on the right; the attention pill is 32px / 13px.
2. A `flex-wrap` split (gap 14px): the cabinet (`flex 999 1 640px`, `min-width: 0`) and the rail (`flex 1 1 320px`, `max-width: 360px` when it has room, `position: sticky; top: 16px`) holding the line panel card and under it the whitelist card. Same in Grid view. Below about 974px of main column the rail wraps under the cabinet and loses `max-width`.
3. Cabinet header on one row: plate "Board No. 1" (or "Panel · <name>"), legend 12px with 24px swatches, toggle Cords | Grid (28px, 12px).
4. Board face aspect 1100/460, `min-width: 620px`, no scroll at 1280 × 800. Nameplates: name 15px, sub 10.5px, padding 3px 9px, min 34px; sockets 36px (spare 34px); tags Special Elite 12px; spare plates 30px; board labels and ghost text 11px.
5. Tag placement follows the rendered size: a `ResizeObserver` measures the face, `u = 1100 / faceWidth` converts the pixel boxes (nameplates 118 × 36, sockets 36 × 36, tags 112 × 26) to viewBox units for `placeTags`, re-placed on resize.
6. Line panel (rail): eyebrow 12px, title 21px; the request card keeps its summary line and reason slip (13px) and drops the "would hear" sentence; "Adjust before approving" 32px; Approve / Decline 36px. Line view: stamp 13px, reply chips 12px, 6px meter with its line, 13px last-call slip, one primary action.
7. Whitelist (rail): title "Who may ring <agent>" 16px; 38px rows with lamp, "Ana → FinOps" (13px semibold, ellipsis), status chip (11px), bits left (11px muted) and a 2px meter along the bottom edge; "+ Whitelist a caller" 34px dashed.

## R4 Other pages
- **The Line**: composer padding 14px, Post as, text box and "Ring the line" 36px. Chips have short labels (`label` in `lib/attack-chips.ts`; `text` stays the question sent) with the full question in `title` and in the accessible name, a number badge and an 18px Ben / Ana initial. A rung chip shows ✓ and dims to 70%. Slips padding 14px 18px, question 15px, stamp 14px; Line meters 300px wide, 12px rows.
- **The Vault**: boxes 14px 16px, title 16px, no "Known window" or "Floor" fields; "Who narrowed it" as 12px chips (`narrowed-by`); Reseal 32px. Three boxes per row at 1280px of main width, two below.
- **The Crypt**: tombstone max 520px, padding 28px 28px 22px, title 30px, candles 70%; fits 900px tall.
- **The Ledger**: 40px rows, 12px cells, 72px seal, 28px filter chips.
- **The Desk**: sections 14px 16px, 88px dial, 56px model cards, Provider / Model / Status on one muted 12px line.
- **Plug in an agent**: 28px step items, step cards 14px 16px, 300px preview column.
- **Welcome**: about half the words; hero is the eyebrow, the h1, one sentence of at most 25 words and two buttons; every later section is a heading plus at most two short sentences or a 3-item list.

## R5 Tests and steering
Unit tests for the tag-box conversion, the rail in both views, the request card, chip labels / titles / names / ✓, the Vault box, the "Viewing as" hint and the menu sizes; old size assertions move to the new tokens. `.kiro/steering/style.md` records the density tokens, 32px targets and the one-screen Switchboard.
