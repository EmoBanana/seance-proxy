"use client";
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
  const [picked, setPicked] = useState<string>();
  const list = secrets.data?.secrets;
  const owners = useMemo(() => [...new Set((list ?? []).map((x) => x.owner))], [list]);
  const vault = picked && owners.includes(picked) ? picked : owners[0];
  const shown = (list ?? []).filter((x) => x.owner === vault);
  return (
    <>
      <PageHeader eyebrow="The Vault · secrets" title="What the dead keep" intro="Each box shows what callers could have worked out, and the floor it never passes." />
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
          <ul aria-label="Safe-deposit boxes" className="m-0 grid list-none gap-5 p-0 min-[1100px]:grid-cols-2">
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
        </>
      )}
    </>
  );
}
