"use client";
import Link from "next/link";
import { useRef } from "react";
import type { NavBadges } from "@/lib/nav";
import { edgeMask, useEdgeFade } from "@/lib/use-edge-fade";
import { cn } from "@/lib/utils";

interface Item {
  href: string;
  /** The spooky name. */
  label: string;
  /** The plain name, lowercase, under it. */
  hint: string;
  badge?: "waiting" | "possessed";
}
interface Group {
  label: string;
  items: Item[];
}
export const GROUPS: Group[] = [
  {
    label: "The exchange",
    items: [
      { href: "/lines", label: "Switchboard", hint: "who rings whom", badge: "waiting" },
      { href: "/calls", label: "The Line", hint: "live calls" },
    ],
  },
  {
    label: "Below ground",
    items: [
      { href: "/secrets", label: "The Vault", hint: "secrets" },
      { href: "/quarantine", label: "The Crypt", hint: "quarantine", badge: "possessed" },
      { href: "/audit", label: "The Ledger", hint: "audit log" },
    ],
  },
  { label: "Back office", items: [{ href: "/settings", label: "The Desk", hint: "settings" }] },
];
export const ITEMS: Item[] = GROUPS.flatMap((g) => g.items);

export const isActive = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

export function Nav({ pathname, badges }: { pathname: string; badges?: NavBadges }) {
  const ref = useRef<HTMLElement>(null);
  const edges = useEdgeFade(ref);
  return (
    <nav ref={ref} style={edgeMask(edges)} aria-label="The exchange" className="relative flex min-w-0 max-w-full flex-col gap-2.5 max-[819px]:flex-row max-[819px]:gap-1 max-[819px]:overflow-x-auto max-[819px]:pb-1">
      {GROUPS.map((g) => (
        <div key={g.label} className="flex flex-col gap-0.5 max-[819px]:flex-row max-[819px]:gap-1">
          <span data-testid="nav-group" className="px-2 pb-[3px] font-engraved text-[11px] font-bold tracking-[0.22em] text-faint max-[819px]:sr-only">
            {g.label}
          </span>
          {g.items.map((item) => {
            const active = isActive(item.href, pathname);
            const n = item.badge ? (badges?.[item.badge] ?? 0) : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[38px] items-center gap-[9px] rounded-[10px] px-2 py-1 no-underline max-[819px]:min-h-9 max-[819px]:shrink-0 max-[819px]:whitespace-nowrap",
                  active ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B,0_0_22px_rgba(139,255,203,.12)] hover:text-gilt" : "text-parchment hover:bg-walnut hover:text-parchment",
                )}
              >
                <span aria-hidden="true" data-testid="nav-lamp" className={cn("h-2 w-2 shrink-0 rounded-full", active ? "bg-ecto shadow-[0_0_10px_#8BFFCB]" : "bg-[#5A4635]")} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-engraved text-[15px] font-bold leading-[1.1] tracking-[0.04em]">{item.label}</span>{" "}
                  <span className="text-[11px] leading-[1.3] text-muted max-[819px]:sr-only">{item.hint}</span>
                </span>
                {n > 0 && (
                  <span data-testid={`badge-${item.badge}`} className={cn("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[11px] font-bold text-soot", item.badge === "waiting" ? "bg-amber" : "bg-possessed")}>
                    {n}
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
