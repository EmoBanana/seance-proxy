"use client";
import { Lock } from "lucide-react";
import Link from "next/link";
import { Atmosphere } from "@/components/shell/atmosphere";
import { Wordmark } from "@/components/shell/wordmark";
import { useSeance } from "@/lib/seance-context";
import { cn } from "@/lib/utils";

const GITHUB = "https://github.com/EmoBanana/seance-proxy";
const WRAP = "mx-auto box-border max-w-[1240px] px-[clamp(20px,4vw,48px)]";
const SECTION_TITLE = "m-0 font-display text-[clamp(36px,4.5vw,56px)] font-normal leading-[1.05] text-parchment";

const PROBLEMS = [
  { no: "01 · the meat proxy", color: "#FFB547", title: "Answers crawl through people", copy: "Ana can't see the budget, so she asks someone who can, who asks someone else. A yes-or-no question takes two days and three inboxes." },
  { no: "02 · the locked door", color: "#FF8A95", title: "Some doors are shut on purpose", copy: "Budgets, margins and pen tests are restricted for good reasons. Handing Ana the spreadsheet isn't the fix." },
  { no: "03 · the séance", color: "#8BFFCB", title: "Answers without access", copy: "The exchange answers inside the vault and lets only the stamped reply out. Ana hears YES. She never sees the figure." },
];
const MOVES = [
  { no: "Move 01", title: "Plug in an agent", copy: "A team vault or a personal familiar becomes a jack. Its owner marks each file: the model may read it, only code may read it, or nobody opens it.", color: "#D9B26A", glow: "rgba(217,178,106,.35)" },
  { no: "Move 02", title: "Patch a line", copy: "A caller asks for a line. The owner approves it and writes the tag: the only replies it can carry and how many bits it may spend.", color: "#FFB547", glow: "rgba(255,181,71,.35)" },
  { no: "Move 03", title: "Ask in Slack", copy: "The spirit model turns the question into blanks to fill. Plain code works out the answer inside the vault, after the auditor has checked the floors.", color: "#8BFFCB", glow: "rgba(139,255,203,.4)" },
  { no: "Move 04", title: "Get a stamped reply", copy: "One stamp comes back, like QUOTE_RM12K or COMPLIANT. The owner gets a receipt and the ledger seals the entry to the one before it.", color: "#8BFFCB", glow: "rgba(139,255,203,.4)" },
];
const LOCKS = [
  { title: "Only the replies on the tag", copy: "A line can say COMPLIANT or NEEDS_REVIEW. It cannot say anything else, however the question is worded." },
  { title: "Floors nobody can cross", copy: "The auditor refuses any reply that would pin a secret tighter than its floor, before code reads the real figure." },
  { title: "The model parses, code answers", copy: "Figures live in code-only files. The model never sees them, so a prompt injection has nothing to leak." },
  { title: "Sealed subjects", copy: "Layoffs, salaries, breaches: one fixed reply, whether or not anything exists." },
  { title: "Bits run out", copy: "Every reply spends bits from the line. When they are gone, the line hangs up." },
  { title: "A ledger you can check", copy: "Each entry carries the seal of the one before it, so a torn-out page shows." },
];

const NAV_LINK = "inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-parchment no-underline hover:text-gilt";

export function Welcome() {
  const s = useSeance();
  return (
    <div className="min-h-screen bg-soot text-parchment">
      <Atmosphere />
      <svg aria-hidden="true" width="0" height="0" className="absolute h-0 w-0 overflow-hidden">
        <defs>
          <filter id="sp-ecto" filterUnits="userSpaceOnUse" x="-100" y="-100" width="900" height="900">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
      </svg>
      <div className="relative z-10">
        <header className={cn(WRAP, "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-[22px]")}>
          <Wordmark compact />
          <nav aria-label="Site" className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <a href="#how" className={NAV_LINK}>How it works</a>
            <a href="#guarantees" className={NAV_LINK}>What it won't say</a>
            <a href={GITHUB} className={NAV_LINK}>GitHub</a>
            <Link href="/lines" className="inline-flex min-h-11 items-center rounded-full border border-brass px-[18px] text-[15px] font-bold text-gilt no-underline hover:bg-walnut hover:text-gilt">
              Enter the exchange
            </Link>
          </nav>
        </header>

        <main id="main">
          <section aria-labelledby="hero-title" className={cn(WRAP, "flex flex-wrap items-center gap-10 pb-[72px] pt-12")}>
            <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
              <span className="font-engraved text-[17px] font-bold tracking-[0.18em] text-brass">In 1920, Edison said he was building a telephone to the dead</span>
              <h1 id="hero-title" className="sp-breathe m-0 font-display text-[clamp(56px,9vw,128px)] font-normal leading-[0.95] text-parchment" style={{ textShadow: "0 0 40px rgba(139,255,203,.35)" }}>
                Number, please?
              </h1>
              <p className="m-0 max-w-[620px] text-xl leading-relaxed text-body">Séance Proxy brings back the telephone exchange, this time for AI agents. Teams plug their vaults in as jacks. Owners patch whitelisted lines to the people who need answers. Every reply comes back with a stamp on it, and no file ever changes hands.</p>
              <div className="flex flex-wrap gap-3">
                <Link href="/lines" className="inline-flex min-h-14 items-center rounded-full bg-brass-light px-7 text-[17px] font-bold text-card no-underline shadow-[inset_0_-3px_0_rgba(0,0,0,.25),0_0_0_1px_#F4D58D,0_0_30px_rgba(217,178,106,.3)] hover:bg-gilt hover:text-card">
                  Enter the exchange
                </Link>
                <Link href="/calls" className="inline-flex min-h-14 items-center rounded-full border border-ecto px-7 text-[17px] font-bold text-ecto no-underline hover:bg-ecto-soft hover:text-ecto">
                  Try to make it spill
                </Link>
              </div>
              {s.mode === "sandbox" && <p className="m-0 text-sm text-muted">The hosted demo runs in a sandbox on sample files. Nothing you type is kept.</p>}
            </div>
            <div className="flex flex-[1_1_340px] flex-col items-center gap-3">
              <Telephone />
              <span className="sp-flicker-slow font-typewriter text-[15px] tracking-[0.06em] text-ecto [text-shadow:0_0_12px_rgba(139,255,203,.5)]">Incoming call · origin unknown</span>
            </div>
          </section>

          <section aria-labelledby="problem-title" className="border-y border-line bg-nav">
            <div className={cn(WRAP, "flex flex-col gap-8 py-[72px]")}>
              <div className="flex max-w-[760px] flex-col gap-3">
                <span className="eyebrow">Why it had to come back</span>
                <h2 id="problem-title" className={SECTION_TITLE}>People became the switchboard</h2>
              </div>
              <ul className="m-0 flex list-none flex-wrap gap-5 p-0">
                {PROBLEMS.map((p) => (
                  <li key={p.no} className="flex min-w-[260px] flex-[1_1_300px] flex-col gap-3 rounded-2xl border border-line bg-card p-[26px]">
                    <span className="font-typewriter text-[15px]" style={{ color: p.color }}>{p.no}</span>
                    <h3 className="m-0 text-[22px] font-bold text-parchment">{p.title}</h3>
                    <p className="m-0 text-base leading-relaxed text-body">{p.copy}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section id="how" aria-labelledby="how-title" className={cn(WRAP, "flex scroll-mt-6 flex-col gap-8 py-20")}>
            <div className="flex max-w-[760px] flex-col gap-3">
              <span className="eyebrow">How it works</span>
              <h2 id="how-title" className={SECTION_TITLE}>Four moves on the board</h2>
            </div>
            <ol className="m-0 flex list-none flex-wrap gap-5 p-0">
              {MOVES.map((m) => (
                <li key={m.no} className="walnut flex min-w-[240px] flex-[1_1_240px] flex-col gap-3.5 rounded-2xl p-6">
                  <span aria-hidden="true" className="socket h-[52px] w-[52px]" style={{ boxShadow: `0 0 18px ${m.glow}` }} />
                  <span className="font-typewriter text-sm" style={{ color: m.color }}>{m.no}</span>
                  <h3 className="engraved m-0 text-2xl tracking-[0.04em]">{m.title}</h3>
                  <p className="m-0 text-[15px] leading-relaxed text-body">{m.copy}</p>
                </li>
              ))}
            </ol>
          </section>

          <section id="guarantees" aria-labelledby="g-title" className="scroll-mt-6 border-t border-line bg-nav">
            <div className={cn(WRAP, "flex flex-wrap gap-10 py-20")}>
              <div className="flex min-w-[280px] flex-[1_1_320px] flex-col gap-4">
                <span className="eyebrow">What it won't say</span>
                <h2 id="g-title" className={SECTION_TITLE}>Dead men tell no tales</h2>
                <p className="m-0 text-[17px] leading-relaxed text-body">Six locks between a caller and a secret. Try them on the line: the sneaky questions are already loaded.</p>
                <Link href="/calls" className="inline-flex min-h-12 items-center self-start rounded-full border border-ecto px-[22px] text-[15px] font-bold text-ecto no-underline hover:bg-ecto-soft hover:text-ecto">
                  Ring a sneaky question
                </Link>
              </div>
              <ul className="m-0 flex min-w-0 flex-[999_1_560px] list-none flex-wrap gap-3.5 p-0">
                {LOCKS.map((l) => (
                  <li key={l.title} className="flex min-w-[240px] flex-[1_1_260px] gap-3.5 rounded-[14px] border border-line bg-card p-5">
                    <Lock aria-hidden className="mt-0.5 h-[22px] w-[22px] shrink-0 text-ecto" strokeWidth={2} />
                    <span className="flex flex-col gap-1.5">
                      <h3 className="m-0 text-[17px] font-bold text-parchment">{l.title}</h3>
                      <p className="m-0 text-sm leading-normal text-body">{l.copy}</p>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </main>

        <footer className="border-t border-line">
          <div className={cn(WRAP, "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-12 pt-8")}>
            <span className="text-sm text-muted">Built with Kiro for Kiroween 2026 · MIT licence</span>
            <span className="flex flex-wrap gap-2">
              <a href={GITHUB} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold">Source on GitHub</a>
              <Link href="/lines" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold">Enter the exchange</Link>
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}

/** A line-art candlestick telephone in brass, with ectoplasm rising from the mouthpiece and a short rattle every 7 s. */
function Telephone() {
  return (
    <svg role="img" aria-label="A candlestick telephone with ectoplasm rising from its mouthpiece" width="360" height="460" viewBox="0 -60 260 340" className="h-auto max-w-full fill-none stroke-brass" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ transformOrigin: "50% 85%", animation: "sp-ring 7s ease-in-out infinite" }}>
      <path d="M130 30 C 104 4, 156 -18, 124 -52" stroke="#8BFFCB" strokeWidth="3.5" style={{ filter: "url(#sp-ecto)", animation: "sp-rise 5s ease-in-out infinite" }} />
      <path d="M148 24 C 172 0, 140 -16, 162 -44" stroke="#8BFFCB" strokeWidth="2.4" opacity=".7" style={{ filter: "url(#sp-ecto)", animation: "sp-rise 6.5s ease-in-out infinite" }} />
      <path d="M112 26 C 92 8, 116 -6, 98 -30" stroke="#8BFFCB" strokeWidth="2" opacity=".5" style={{ filter: "url(#sp-ecto)", animation: "sp-rise 7.5s ease-in-out infinite" }} />
      <ellipse cx="130" cy="42" rx="30" ry="9" />
      <path d="M100 42 C 102 68, 158 68, 160 42" />
      <path d="M119 66 L 119 240 M141 66 L 141 240" />
      <path d="M141 126 L 180 126 L 180 112" />
      <path d="M172 112 L 212 112 L 212 124 L 202 124 L 202 186 L 182 186 L 182 124 L 172 124 Z" />
      <path d="M192 186 C 208 228, 236 248, 190 262" stroke="#8BFFCB" strokeDasharray="10 9" style={{ filter: "url(#sp-ecto)", animation: "sp-flow 1.6s linear infinite" }} />
      <path d="M58 258 C 58 228, 202 228, 202 258" />
      <ellipse cx="130" cy="260" rx="78" ry="14" />
      <circle cx="130" cy="42" r="6" stroke="#8BFFCB" style={{ animation: "sp-flicker 4s infinite" }} />
    </svg>
  );
}
