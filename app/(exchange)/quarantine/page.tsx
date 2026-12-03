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
      <PageHeader red eyebrow="The Crypt · quarantine" title="Lines that asked too much" intro="A suspicious line hangs up and rests here until its owner decides." />
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}
      <section aria-label="Possessed lines" className="flex min-w-0 flex-col items-center gap-6">
        {!st ? (
          <p className="m-0 text-[13px] text-body">Connecting the switchboard…</p>
        ) : possessed.length === 0 ? (
          <p className="m-0 self-start text-sm text-body">The crypt is empty. Every line is behaving.</p>
        ) : (
          possessed.map((l) => (
            <QuarantineCard
              key={l.id}
              line={l}
              jacks={st.jacks}
              reasons={reasonsFor(l, secrets.data?.secrets ?? [])}
              questions={(calls.data?.results ?? []).filter((r) => r.lineId === l.id)}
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
          ))
        )}
      </section>
    </>
  );
}
