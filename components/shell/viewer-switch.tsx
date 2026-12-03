"use client";
import { Select } from "@/components/ui/input";
import type { Mode } from "@/lib/types";
import { viewersFor } from "@/lib/viewer";

/** A stand-in for sign-in: sets the x-seance-viewer header. Owner-only panels follow it. */
export function ViewerSwitch({ mode, viewer, onChange }: { mode: Mode | undefined; viewer: string | undefined; onChange(id: string): void }) {
  const options = viewersFor(mode);
  return (
    <div className="flex flex-col gap-1.5 max-[819px]:flex-row max-[819px]:items-center max-[819px]:gap-3">
      <label className="flex flex-col gap-1.5 font-engraved text-[11px] font-bold tracking-[0.2em] text-faint max-[819px]:flex-1 max-[819px]:flex-row max-[819px]:items-center max-[819px]:gap-3 max-[819px]:text-muted">
        Viewing as
        <Select aria-label="Viewing as" aria-describedby="viewing-as-hint" className="h-[34px] font-sans text-sm font-medium normal-case tracking-normal max-[819px]:flex-1" value={viewer ?? ""} onChange={(e) => onChange(e.target.value)} disabled={!viewer}>
          {!viewer && <option value="">…</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      <p id="viewing-as-hint" className="m-0 px-0.5 text-[11px] text-muted max-[819px]:sr-only">
        See it as someone else.
      </p>
    </div>
  );
}
