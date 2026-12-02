import { Fragment } from "react";

/** The → glyph is missing from some system fonts, so it is drawn with CSS. The character stays in the text for screen readers and tests. */
export function Arrow() {
  return <span className="arrow">{" → "}</span>;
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
