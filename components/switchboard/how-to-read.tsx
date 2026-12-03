const STEPS = [
  "Agents plug in along the top. Each one answers for a team or a person.",
  "Callers sit along the bottom. A cord between them is a whitelisted line.",
  "Click the tag on a cord to see what that line may say and how much it has left.",
];

/** The plate "How to read the board": three steps, each numbered inside a small brass socket. */
export function HowToRead() {
  return (
    <aside aria-labelledby="how-title" className="flex flex-[1_1_300px] flex-col gap-3.5 rounded-2xl border border-brass-edge bg-card px-[22px] py-5 shadow-[inset_0_1px_0_rgba(244,213,141,.12)]">
      <h2 id="how-title" className="m-0 font-engraved text-[17px] font-bold tracking-[0.14em] text-gilt">
        How to read the board
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {STEPS.map((t, i) => (
          <li key={t} className="flex items-start gap-3">
            <span aria-hidden="true" className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[#050302] font-display text-sm text-gilt shadow-[0_0_0_3px_#8A6A35,0_0_0_4px_#3B2716]">
              {i + 1}
            </span>
            <span className="text-sm leading-relaxed text-body">{t}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
