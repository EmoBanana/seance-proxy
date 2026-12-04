"use client";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { SecretCard } from "@/components/secrets/secret-card";
import { Button } from "@/components/ui/button";
import { friendly } from "@/lib/errors";
import { nameOf, plural } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";
import { cn } from "@/lib/utils";

export default function SecretsPage() {
  const s = useSeance();
  const st = s.state;
  const secrets = usePoll((sig) => s.api.secrets(sig), { key: `secrets:${s.viewer ?? ""}`, enabled: !!st });
  const [picked, setPicked] = useState<string>();
  const list = secrets.data?.secrets;
  const owners = useMemo(() => [...new Set((list ?? []).map((x) => x.owner))], [list]);
  const vault = picked && owners.includes(picked) ? picked : owners[0];
  const shown = (list ?? []).filter((x) => x.owner === vault);
  // With nothing to show: offer the first team whose vault holds secrets (from the settings), else the first vault team.
  const empty = list?.length === 0;
  const settings = usePoll((sig) => s.api.settings(sig), { key: `secrets-owners:${s.viewer ?? ""}`, everyMs: 60_000, enabled: !!st && empty });
  const teams = (st?.jacks ?? []).filter((j) => j.kind === "team" && j.id !== s.viewer);
  const holder = teams.find((j) => settings.data?.vaults.some((v) => v.jack === j.id && (v.counts?.secrets ?? 0) > 0)) ?? (settings.data ? undefined : teams.find((j) => j.answeredBy === "vault"));
  return (
    <>
      <PageHeader eyebrow="The Vault · secrets" title="What the dead keep" intro="Each box shows what callers could have worked out, and the floor it never passes." />
      {!list ? (
        <p className="m-0 text-[13px] text-body">{secrets.error ? "The switchboard is unreachable." : "Checking the vault…"}</p>
      ) : list.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 text-[13px] text-body">You don't own any secrets.</p>
          {holder && (
            <Button variant="secondary" size="sm" onClick={() => s.setViewer(holder.id)}>
              View as {holder.name}
            </Button>
          )}
        </div>
      ) : (
        <>
          {owners.length > 1 && (
            <div role="group" aria-label="Choose a vault" className="flex flex-wrap gap-2">
              {owners.map((o) => (
                <button key={o} type="button" aria-pressed={o === vault} onClick={() => setPicked(o)} className={cn("inline-flex min-h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold", o === vault ? "border-gilt bg-[#3B2716] text-gilt" : "border-ink-brown bg-card text-body hover:text-parchment")}>
                  <span className="font-engraved text-base font-bold tracking-[0.06em]">{nameOf(st?.jacks, o)}</span>
                  <span className="text-xs">{plural(list.filter((x) => x.owner === o).length, "secret")}</span>
                </button>
              ))}
            </div>
          )}
          <div className="@container">
          <ul aria-label="Safe-deposit boxes" data-testid="vault-grid" className="m-0 grid list-none gap-3.5 p-0 @min-[720px]:grid-cols-2 @min-[1280px]:grid-cols-3">
            {shown.map((x, i) => (
              <li key={x.key} className="min-w-0">
                <SecretCard
                  secret={x}
                  box={i + 1}
                  jacks={st?.jacks}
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
          </div>
        </>
      )}
    </>
  );
}
