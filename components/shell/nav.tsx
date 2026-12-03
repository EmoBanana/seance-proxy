import Link from "next/link";
import type { NavBadges } from "@/lib/nav";
import { cn } from "@/lib/utils";

interface Item {
  href: string;
  label: string;
  hint: string;
  badge?: "waiting" | "possessed";
}
export const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "The exchange",
    items: [
      { href: "/lines", label: "Switchboard", hint: "who may ring whom", badge: "waiting" },
      { href: "/calls", label: "Live calls", hint: "the line" },
    ],
  },
  {
    label: "Below ground",
    items: [
      { href: "/secrets", label: "Secrets", hint: "the vault" },
      { href: "/quarantine", label: "Quarantine", hint: "the crypt", badge: "possessed" },
      { href: "/audit", label: "Audit log", hint: "the ledger" },
    ],
  },
  { label: "Back office", items: [{ href: "/settings", label: "Settings", hint: "the operator’s desk" }] },
];

export const isActive = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

export function Nav({ pathname, badges }: { pathname: string; badges?: NavBadges }) {
  return (
    <nav aria-label="The exchange" className="flex flex-col gap-5 max-[819px]:grid max-[819px]:grid-cols-2 max-[819px]:gap-x-4 max-[819px]:gap-y-2 max-[560px]:grid-cols-1">
      {GROUPS.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          <span className="px-3 pb-1.5 font-engraved text-[13px] font-bold tracking-[0.22em] text-faint">{g.label}</span>
          {g.items.map((item) => {
            const active = isActive(item.href, pathname);
            const n = item.badge ? (badges?.[item.badge] ?? 0) : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center gap-3 rounded-[10px] px-3 py-1.5 no-underline",
                  active ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B,0_0_22px_rgba(139,255,203,.12)] hover:text-gilt" : "text-parchment hover:bg-walnut hover:text-parchment",
                )}
              >
                <span aria-hidden="true" className={cn("h-[9px] w-[9px] shrink-0 rounded-full", active ? "bg-ecto shadow-[0_0_10px_#8BFFCB]" : "bg-[#5A4635]")} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-semibold">{item.label}</span>
                  <span className="font-engraved text-[13px] font-bold tracking-[0.02em] text-muted">{item.hint}</span>
                </span>
                {n > 0 && (
                  <span data-testid={`badge-${item.badge}`} className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold text-soot", item.badge === "waiting" ? "bg-amber" : "bg-possessed")}>
                    {item.badge === "waiting" ? `${n} waiting` : n}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
