import { Search } from "lucide-react";
import { FILTERS, type Filter } from "@/lib/patchbay";
import { cn } from "@/lib/utils";

/** "Ring for…" and the filter chips. Shown above the cabinet when there are more than 6 jacks or 6 callers. */
export function BayFilters({ query, onQuery, filter, onFilter }: { query: string; onQuery(q: string): void; filter: Filter; onFilter(f: Filter): void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
      <label className="flex min-h-11 items-center gap-2 rounded-full border border-ink-brown bg-nav px-3.5 text-muted focus-within:border-gilt focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ecto">
        <Search aria-hidden className="h-4 w-4" strokeWidth={2} />
        <span className="sr-only">Ring for a jack or a caller</span>
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Ring for…" className="h-10 w-[200px] border-0 bg-transparent text-sm font-medium text-parchment outline-none" />
      </label>
      <div role="group" aria-label="Show" className="inline-flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => onFilter(f.key)} className={cn("min-h-11 rounded-full border px-3.5 text-[13px] font-semibold", filter === f.key ? "border-gilt bg-[#3B2716] text-gilt" : "border-ink-brown bg-nav text-body hover:text-parchment")}>
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}
