import { Activity, KeyRound, ListTree, ScrollText, Settings, Skull } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/", label: "Lines", icon: ListTree },
  { href: "/calls", label: "Live calls", icon: Activity },
  { href: "/secrets", label: "Secrets", icon: KeyRound },
  { href: "/quarantine", label: "Quarantine", icon: Skull },
  { href: "/audit", label: "Audit log", icon: ScrollText },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function Nav({ pathname }: { pathname: string }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", active ? "bg-raised text-teal" : "text-muted hover:bg-raised hover:text-ink")}
          >
            <Icon aria-hidden className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
