"use client";
import { Select } from "@/components/ui/input";
import type { Jack, Mode } from "@/lib/types";
import { viewerOptions } from "@/lib/viewer";

/** A stand-in for sign-in: sets the x-seance-viewer header. Owner-only panels follow it. */
export function ViewerSwitch({ mode, jacks, viewer, onChange }: { mode: Mode | undefined; jacks: readonly Jack[] | undefined; viewer: string | undefined; onChange(id: string): void }) {
  const options = viewerOptions(jacks, mode);
  return (
    <div className="flex flex-col gap-1.5 max-[819px]:flex-row max-[819px]:items-center max-[819px]:gap-3">
      <label className="flex flex-col gap-1.5 font-engraved text-[11px] font-bold tracking-[0.2em] text-faint max-[819px]:flex-1 max-[819px]:flex-row max-[819px]:items-center max-[819px]:gap-3 max-[819px]:text-muted">
        Viewing as
        <Select aria-label="Viewing as" aria-describedby="viewing-as-hint" wrapClassName="max-[819px]:flex-1 max-[819px]:min-w-0" className="h-[34px] font-sans text-sm font-medium normal-case tracking-normal" value={viewer ?? ""} onChange={(e) => onChange(e.target.value)} disabled={!viewer}>
          {(!viewer || !options.some((o) => o.id === viewer)) && <option value={viewer ?? ""}>{viewer ? (viewer === "admin" ? "Admin" : viewer) : "…"}</option>}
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
