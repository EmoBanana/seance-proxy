import { ArrowRight } from "lucide-react";
import { Fragment } from "react";

/**
 * The → glyph is missing from some system fonts, so it is drawn as an icon. The text "→" stays in the DOM (visually
 * hidden) so screen readers, copy-paste and tests read "Ana → FinOps".
 */
export function Arrow() {
  return (
    <span className="mx-1 inline-flex items-center align-[-0.125em]">
      <ArrowRight aria-hidden className="h-[0.9em] w-[0.9em]" />
      <span className="sr-only">{" → "}</span>
    </span>
  );
}

/** "Ana → FinOps" with every → drawn by <Arrow/>. */
export function Arrowed({ text }: { text: string }) {
  const parts = text.split(/ ?→ ?/);
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <Arrow />}
          {p}
        </Fragment>
      ))}
    </>
  );
}
