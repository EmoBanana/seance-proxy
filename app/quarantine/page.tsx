"use client";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { QuarantineCard } from "@/components/quarantine/quarantine-card";
import { friendly } from "@/lib/errors";
import { jurorNote, reasonsFor } from "@/lib/quarantine";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

export default function QuarantinePage() {
  const s = useSeance();
  const st = s.state;
  const [notice, setNotice] = useState<string>();
  const owner = (st?.owns.length ?? 0) > 0;
  // Only owners can ask for secrets and for the calls to their lines; others just see the line and its reasons.
  const secrets = usePoll((sig) => s.api.secrets(sig), { key: `q-secrets:${s.viewer ?? ""}`, enabled: !!st && owner });
  const calls = usePoll((sig) => s.api.calls(0, sig), { key: `q-calls:${s.viewer ?? ""}`, enabled: !!st && owner });
  const possessed = useMemo(() => (st?.lines ?? []).filter((l) => l.status === "POSSESSED"), [st?.lines]);
  return (
    <>
      <PageHeader title="Quarantine" subtitle="the crypt" />
      {notice && (
        <p role="alert" className="mb-4 text-sm text-red">
          {notice}
        </p>
      )}
      {!st ? (
        <p className="text-sm text-muted">Connecting the switchboard…</p>
      ) : possessed.length === 0 ? (
        <p className="text-sm text-muted">The crypt is empty.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {possessed.map((l) => (
            <QuarantineCard
              key={l.id}
              line={l}
              jacks={st.jacks}
              reasons={reasonsFor(l, secrets.data?.secrets ?? [])}
              {...(jurorNote(l.id, calls.data?.results ?? []) ? { jurorNote: jurorNote(l.id, calls.data?.results ?? []) as string } : {})}
              canRelease={s.owns(l.to)}
              onRelease={async (id) => {
                setNotice(undefined);
                try {
                  await s.api.releaseLine(id);
                  s.refresh();
                } catch (e) {
                  setNotice(friendly(e).message);
                }
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
