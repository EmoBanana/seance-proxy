"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { QuarantineCard } from "@/components/quarantine/quarantine-card";
import { friendly } from "@/lib/errors";
import { jurorNote, reasonsFor } from "@/lib/quarantine";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

const STEPS = [
  "Before code reads a figure, the auditor imagines every reply the question could get.",
  "If any of them would squeeze a secret past its floor, nobody gets a reply. The refusal doesn't depend on the real figure, so it gives nothing away.",
  "The line hangs up and lands here, and the owner gets a receipt.",
];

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
      <PageHeader red eyebrow="Quarantine · the crypt" title="Lines that asked too much" intro="When a caller's questions start closing in on a secret, the auditor refuses the next reply and the line hangs up. It rests here until the jack's owner decides what happens next." />
      {notice && (
        <p role="alert" className="m-0 text-sm text-possessed-text">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap items-start gap-7">
        <section aria-label="Possessed lines" className="flex min-w-0 flex-[999_1_520px] flex-col items-center gap-12">
          {!st ? (
            <p className="m-0 text-sm text-body">Connecting the switchboard…</p>
          ) : possessed.length === 0 ? (
            <p className="m-0 self-start text-lg text-body">The crypt is empty. Every line is behaving.</p>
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
        <aside aria-labelledby="rules-title" className="flex min-w-0 flex-[1_1_300px] flex-col gap-[18px] rounded-[18px] border border-line bg-card p-6">
          <h2 id="rules-title" className="engraved m-0 text-xl tracking-[0.08em]">
            How a line gets possessed
          </h2>
          <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
            {STEPS.map((t, i) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-brass font-display text-sm text-gilt">
                  {i + 1}
                </span>
                <span className="text-sm leading-relaxed text-body">{t}</span>
              </li>
            ))}
          </ol>
          <Link href="/audit" className="inline-flex min-h-11 items-center self-start text-sm font-semibold">
            See it in the ledger
          </Link>
        </aside>
      </div>
    </>
  );
}
