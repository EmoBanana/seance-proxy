import Link from "next/link";

/** Brass ring logo with an ecto centre and wisp, the name and the tagline. */
export function Wordmark({ compact }: { compact?: boolean }) {
  const size = compact ? 36 : 40;
  return (
    <Link href="/" className="flex items-center gap-3 px-1 no-underline hover:no-underline">
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 40 40" className="shrink-0" fill="none" stroke="#D9B26A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="20" cy="20" r="18" />
        <circle cx="20" cy="20" r="6" stroke="#8BFFCB" />
        <path d="M20 14 C 15 9, 23 6, 19 2" stroke="#8BFFCB" />
        <path d="M9 31 L 15 25 M31 31 L 25 25" />
      </svg>
      <span className="flex flex-col gap-1">
        <span className={compact ? "font-display text-2xl leading-none text-brass-light" : "whitespace-nowrap font-display text-2xl leading-none text-brass-light"}>Séance Proxy</span>
        {!compact && <span className="whitespace-nowrap font-engraved text-[13px] font-bold tracking-[0.08em] text-muted">The Midnight Exchange</span>}
      </span>
    </Link>
  );
}
