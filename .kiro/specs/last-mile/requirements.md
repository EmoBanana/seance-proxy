# Requirements: last-mile (spec 13)

A layout audit of `main` after spec 12 (1440×900, 1280×800, 390×844). Change nothing else: no `core/`, no `server/`, no copy outside the lines below, no new dependencies.

## R1. No sideways page scroll on phones
- At 390px no page scrolls sideways (`document.documentElement.scrollWidth <= window.innerWidth`), including the Switchboard Grid view and The Ledger.
- Every `overflow-auto` / `overflow-x-auto` wrapper is positioned (`relative`) so `.sr-only` spans cannot escape it.
- The shell's root flex container has `overflow-x-clip` (not `hidden`, so the sticky side menu keeps working).
- `e2e/no-sideways-scroll.spec.ts` checks `/`, `/lines` (Cords, then Grid), `/calls`, `/secrets`, `/quarantine`, `/audit`, `/settings`, `/agents/new` at 390×844.

## R2. A cue where something scrolls sideways
- `fadeEdges(scrollLeft, clientWidth, scrollWidth) → { left, right }` with a 2px tolerance; `useEdgeFade(ref)` updates on scroll and on resize.
- A 28px mask fade on each edge with more content beyond it; nothing fades when everything fits.
- Used on the board wrapper, the Grid wrapper, the `Table` wrapper and the nav row under 820px.
- Unit tests: fits → none; at the start → right; in the middle → both; at the end → left.

## R3. Builder download hint
- Not clean and no issue shown → "Finish each step to download."
- At least one issue shown → "Fix the marked fields to download."
- Clean → no hint.

## R4. Builder, Questions step
- "The question" is a `<textarea rows={2}>`, `resize-none`, same classes without `h-9`, with `py-1.5`. Topic stays an input.

## R5. Finish
- typecheck, test, test:leak, test:vercel, check:pii, build and e2e pass.
- Screenshots on the orphan branch `screenshots/last-mile`; one PR into `main`.
