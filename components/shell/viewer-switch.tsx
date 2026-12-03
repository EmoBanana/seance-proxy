"use client";
import { Select } from "@/components/ui/input";
import type { Mode } from "@/lib/types";
import { viewersFor } from "@/lib/viewer";

/** A stand-in for sign-in: sets the x-seance-viewer header. Owner-only panels follow it. */
export function ViewerSwitch({ mode, viewer, onChange }: { mode: Mode | undefined; viewer: string | undefined; onChange(id: string): void }) {
  const options = viewersFor(mode);
  return (
    <label className="flex flex-col gap-1.5 max-[819px]:flex-row max-[819px]:items-center max-[819px]:gap-3 font-engraved text-xs font-bold tracking-[0.2em] text-faint max-[819px]:text-muted">
      Viewing as
      <Select aria-label="Viewing as" className="font-sans text-sm font-medium normal-case tracking-normal max-[819px]:flex-1" value={viewer ?? ""} onChange={(e) => onChange(e.target.value)} disabled={!viewer}>
        {!viewer && <option value="">…</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}
