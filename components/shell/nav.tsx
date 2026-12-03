import { KeyRound, LayoutGrid, Phone, ScrollText, Settings, Skull, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { NavBadges } from "@/lib/nav";
import { cn } from "@/lib/utils";

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "waiting" | "possessed";
}
export const ITEMS: Item[] = [
  { href: "/lines", label: "Switchboard", icon: LayoutGrid, badge: "waiting" },
  { href: "/calls", label: "Live calls", icon: Phone },
  { href: "/secrets", label: "Secrets", icon: KeyRound },
  { href: "/quarantine", label: "Quarantine", icon: Skull, badge: "possessed" },
  { href: "/audit", label: "Audit log", icon: ScrollText },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const isActive = (href: string, pathname: string): boolean => pathname === href || pathname.startsWith(`${href}/`);

export function Nav({ pathname, badges }: { pathname: string; badges?: NavBadges }) {
  return (
    <nav aria-label="The exchange" className="flex flex-col gap-1 max-[819px]:flex-row max-[819px]:overflow-x-auto max-[819px]:pb-1">
      {ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        const n = item.badge ? (badges?.[item.badge] ?? 0) : 0;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-[10px] px-3 py-1.5 no-underline max-[819px]:min-h-11 max-[819px]:shrink-0 max-[819px]:whitespace-nowrap",
              active ? "bg-[#2B1B12] text-gilt shadow-[inset_0_0_0_1px_#6B4A2B] hover:text-gilt" : "text-body hover:bg-walnut hover:text-parchment",
            )}
          >
            <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
            <span className="flex-1 text-[15px] font-semibold">{item.label}</span>
            {n > 0 && (
              <span data-testid={`badge-${item.badge}`} className={cn("whitespace-nowrap rounded-full px-2 py-[3px] text-[11px] font-bold text-soot", item.badge === "waiting" ? "bg-amber" : "bg-possessed")}>
                {item.badge === "waiting" ? `${n} waiting` : n}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
