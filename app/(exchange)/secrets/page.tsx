"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { SecretCard } from "@/components/secrets/secret-card";
import { friendly } from "@/lib/errors";
import { nameOf, plural } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";
import { cn } from "@/lib/utils";

export default function SecretsPage() {
  const s = useSeance();
  const st = s.state;
  const secrets = usePoll((sig) => s.api.secrets(sig), { key: `secrets:${s.viewer ?? ""}`, enabled: !!st });
  const settings = usePoll((sig) => s.api.settings(sig), { key: `secrets-settings:${s.viewer ?? ""}`, everyMs: 30_000, enabled: !!st });
  const [picked, setPicked] = useState<string>();
  const list = secrets.data?.secrets;
  const owners = useMemo(() => [...new Set((list ?? []).map((x) => x.owner))], [list]);
  const vault = picked && owners.includes(picked) ? picked : owners[0];
  const shown = (list ?? []).filter((x) => x.owner === vault);
  const status = settings.data?.vaults.find((v) => v.jack === vault);
  const lineName = (id: string) => {
    const l = st?.lines.find((x) => x.id === id);
    return l ? `${nameOf(st?.jacks, l.from)} → ${nameOf(st?.jacks, l.to)}` : undefined;
  };
  return (
    <>
      <PageHeader eyebrow="Secrets · the vault" title="What the dead keep" intro="Each box holds a figure that never leaves its file. You see what callers could have worked out from every reply so far, and the floor that window can never shrink past." />
      {!list ? (
        <p className="m-0 text-sm text-body">{secrets.error ? "The switchboard is unreachable." : "Checking the vault…"}</p>
      ) : list.length === 0 ? (
        <p className="m-0 text-sm text-body">Nothing to show: you don't own any secrets. Switch Viewing as to a team owner such as FinOps.</p>
      ) : (
        <>
          {owners.length > 1 && (
            <div role="group" aria-label="Choose a vault" className="flex flex-wrap gap-2">
              {owners.map((o) => (
                <button key={o} type="button" aria-pressed={o === vault} onClick={() => setPicked(o)} className={cn("inline-flex min-h-12 items-center gap-2.5 rounded-full border px-5 text-[15px] font-semibold", o === vault ? "border-gilt bg-[#3B2716] text-gilt" : "border-ink-brown bg-card text-body hover:text-parchment")}>
                  <span className="font-engraved text-lg font-bold tracking-[0.06em]">{nameOf(st?.jacks, o)}</span>
                  <span className="text-xs">{plural(list.filter((x) => x.owner === o).length, "secret")}</span>
                </button>
              ))}
            </div>
          )}
          <ul aria-label="Safe-deposit boxes" className="m-0 grid list-none gap-5 p-0 xl:grid-cols-2">
            {shown.map((x, i) => (
              <li key={x.key} className="min-w-0">
                <SecretCard
                  secret={x}
                  box={i + 1}
                  jacks={st?.jacks}
                  lineName={lineName}
                  canReseal={s.owns(x.owner)}
                  onReseal={async (key) => {
                    try {
                      await s.api.reseal(key);
                    } catch (e) {
                      throw friendly(e);
                    }
                    secrets.refresh();
                  }}
                />
              </li>
            ))}
          </ul>
          <p className="m-0 text-[13px] leading-relaxed text-muted">Reseal when the real figure changes, for example at month end. The known window goes back to the full range and the ledger notes who resealed it.</p>
          <section aria-labelledby="files-title" className="flex flex-col gap-3.5 rounded-2xl border border-line bg-card p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
              <h2 id="files-title" className="engraved m-0 text-[22px]">
                Files in this vault
              </h2>
              <span className="text-[13px] text-muted">Anything not listed is never opened</span>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-2.5 p-0" data-testid="vault-files">
              {[
                ["Model reads", status?.counts ? plural(status.counts.modelFiles, "file") : "…", "#8BFFCB"],
                ["Code only", status?.counts ? plural(status.counts.codeOnlyFiles, "file") : "…", "#D9B26A"],
                ["Never opened", "everything not listed", "#FF8A95"],
              ].map(([k, v, c]) => (
                <li key={k} className="flex min-w-[180px] flex-[1_1_180px] items-center justify-between gap-3 rounded-[10px] border border-line bg-row px-4 py-3">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold" style={{ color: c }}>
                    <span aria-hidden="true" className="h-[7px] w-[7px] rounded-full" style={{ background: c }} />
                    {k}
                  </span>
                  <span className="font-typewriter text-sm text-parchment">{v}</span>
                </li>
              ))}
            </ul>
            <Link href="/agents/new" className="inline-flex min-h-11 items-center self-start text-sm font-semibold">
              Change what this vault may open
            </Link>
          </section>
        </>
      )}
    </>
  );
}
