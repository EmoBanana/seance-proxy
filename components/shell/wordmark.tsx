import Link from "next/link";

/** Brass ring logo with an ecto centre and wisp, the name and the tagline (the tagline hides in the compact top bar). */
export function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-[9px] px-0.5 no-underline hover:no-underline">
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 40 40" className="shrink-0" fill="none" stroke="#D9B26A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="20" cy="20" r="18" />
        <circle cx="20" cy="20" r="6" stroke="#8BFFCB" />
        <path d="M20 14 C 15 9, 23 6, 19 2" stroke="#8BFFCB" />
        <path d="M9 31 L 15 25 M31 31 L 25 25" />
      </svg>
      <span className="flex flex-col">
        <span className="whitespace-nowrap font-display text-[21px] leading-none text-brass-light">Séance Proxy</span>{" "}
        {!compact && <span className="mt-1 whitespace-nowrap font-engraved text-xs font-bold tracking-[0.02em] text-muted max-[819px]:hidden">The Midnight Exchange</span>}
      </span>
    </Link>
  );
}
