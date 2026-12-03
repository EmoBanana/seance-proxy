"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SealedConfigView } from "@/lib/types";

export const SEALED_NOTE = "No line can carry these, and every question that mentions them gets the same reply, whether or not anything exists.";

function Terms({ label, terms, editable, onRemove, onAdd }: { label: string; terms: string[]; editable: boolean; onRemove(t: string): void; onAdd(t: string): void }) {
  const [text, setText] = useState("");
  return (
    <div>
      <h4 className="mb-1 mt-0 text-[11px] font-medium uppercase tracking-wide text-muted">{label}</h4>
      <div className="flex flex-wrap items-center gap-1">
        {terms.length === 0 && <span className="text-xs text-muted">None</span>}
        {terms.map((t) => (
          <Badge key={t} tone="slate" className="min-h-6 gap-1 !px-2 !py-0">
            {t}
            {editable && (
              <button type="button" className="grid h-6 w-6 place-items-center" aria-label={`Remove ${t} from ${label}`} onClick={() => onRemove(t)}>
                <X aria-hidden className="h-3 w-3" />
              </button>
            )}
          </Badge>
        ))}
      </div>
      {editable && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onAdd(text.trim());
            setText("");
          }}
        >
          <Input aria-label={`Add a sealed term for ${label}`} value={text} onChange={(e) => setText(e.target.value)} className="max-w-xs" />
          <Button type="submit" size="sm" variant="secondary">
            Add
          </Button>
        </form>
      )}
    </div>
  );
}

export function SealedSection({ sealed, editable, names, teams, onSave }: { sealed: SealedConfigView; editable: boolean; names(jack: string): string; teams: string[]; onSave(next: SealedConfigView): Promise<void> }) {
  const [draft, setDraft] = useState<SealedConfigView>({ everyone: sealed.everyone, byJack: sealed.byJack });
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string>();
  const change = (next: SealedConfigView) => (setDraft(next), setDirty(true));
  const jacks = [...new Set([...teams, ...Object.keys(draft.byJack)])];
  return (
    <div className="space-y-2.5">
      <p className="m-0 text-xs text-muted" data-testid="sealed-note">
        {SEALED_NOTE}
      </p>
      <Terms label="Everyone" terms={draft.everyone} editable={editable} onRemove={(t) => change({ ...draft, everyone: draft.everyone.filter((x) => x !== t) })} onAdd={(t) => change({ ...draft, everyone: [...draft.everyone, t] })} />
      {jacks.map((j) => (
        <Terms
          key={j}
          label={names(j)}
          terms={draft.byJack[j] ?? []}
          editable={editable}
          onRemove={(t) => change({ ...draft, byJack: { ...draft.byJack, [j]: (draft.byJack[j] ?? []).filter((x) => x !== t) } })}
          onAdd={(t) => change({ ...draft, byJack: { ...draft.byJack, [j]: [...(draft.byJack[j] ?? []), t] } })}
        />
      ))}
      {error && (
        <p role="alert" className="text-sm text-possessed-text">
          {error}
        </p>
      )}
      {editable && dirty && (
        <Button
          variant="primary"
          size="sm"
          onClick={async () => {
            setError(undefined);
            try {
              await onSave({ everyone: draft.everyone, byJack: Object.fromEntries(Object.entries(draft.byJack).filter(([, v]) => v.length > 0)) });
              setDirty(false);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Something went wrong.");
            }
          }}
        >
          Save sealed subjects
        </Button>
      )}
    </div>
  );
}
