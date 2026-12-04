"use client";
import { useRef, type HTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes } from "react";
import { edgeMask, useEdgeFade } from "@/lib/use-edge-fade";
import { cn } from "@/lib/utils";

export function Table({ className, ...p }: HTMLAttributes<HTMLTableElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const edges = useEdgeFade(ref);
  return (
    <div ref={ref} className="relative w-full overflow-x-auto" style={edgeMask(edges)}>
      <table className={cn("w-full border-collapse text-left text-xs", className)} {...p} />
    </div>
  );
}
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => <th scope="col" className={cn("border-b border-line px-3 py-1.5 font-engraved text-xs font-bold uppercase tracking-[0.14em] text-muted", className)} {...p} />;
export const Td = ({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) => <td className={cn("border-b border-line px-3 py-2 align-middle", className)} {...p} />;
