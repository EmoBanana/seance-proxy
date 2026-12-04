# Design: last-mile (spec 13)

## Sideways scroll
- `relative` on the Grid wrapper (`components/patchbay/patch-bay.tsx`), the `Table` wrapper (`components/ui/table.tsx`) and the board wrapper (`components/switchboard/board.tsx`). The nav row (`components/shell/nav.tsx`) is already `relative`.
- `overflow-x-clip` on the root flex container in `components/shell/shell.tsx`. `clip` does not create a scroll container, so `position: sticky` inside still works.

## Edge fade (`lib/use-edge-fade.ts`)
- `fadeEdges(scrollLeft, clientWidth, scrollWidth)`: `left = scrollLeft > 2`, `right = scrollLeft + clientWidth < scrollWidth - 2`.
- `edgeMask({ left, right })`: returns `{}` when neither edge fades, else `maskImage` / `WebkitMaskImage` set to `linear-gradient(to right, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%)` with the faded stops only on the active edges.
- `useEdgeFade(ref)`: reads the element on mount, on `scroll` (passive) and through a `ResizeObserver` on the element and its first child (the content can grow without the box resizing). Returns `{ left, right }`; state only changes when a flag flips.
- The nav row is flex-col above 820px, so it never overflows there and never fades.

## Builder
- Hint: `!clean && (preview.length ? "Fix the marked fields to download." : "Finish each step to download.")`, where `preview` is every shown issue.
- The question: `<textarea rows={2}>` with `resize-none py-1.5` and the input's other classes.

## Tests
- `lib/use-edge-fade.test.ts`: the four `fadeEdges` cases.
- `components/builder/builder.test.tsx`: fresh page shows "Finish each step to download."; after an issue is shown, "Fix the marked fields to download."
- `e2e/no-sideways-scroll.spec.ts`: one page, 390×844, eight routes plus the Grid view.
