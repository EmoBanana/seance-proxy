"use client";
import { SecretCard } from "@/components/secrets/secret-card";
import { PageHeader } from "@/components/page-header";
import { friendly } from "@/lib/errors";
import { nameOf } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

export default function SecretsPage() {
  const s = useSeance();
  const st = s.state;
  const secrets = usePoll((sig) => s.api.secrets(sig), { key: `secrets:${s.viewer ?? ""}`, enabled: !!st });
  const list = secrets.data?.secrets;
  const lineName = (id: string) => {
    const l = st?.lines.find((x) => x.id === id);
    return l ? `${nameOf(st?.jacks, l.from)} → ${nameOf(st?.jacks, l.to)}` : undefined;
  };
  return (
    <>
      <PageHeader title="Secrets" subtitle="What anyone could know, and who narrowed it. Owners only." />
      {!list ? (
        <p className="text-sm text-muted">{secrets.error ? "The switchboard is unreachable." : "Checking the vault…"}</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-muted">Nothing to show: you don't own any secrets. Switch Viewing as to a team owner such as FinOps.</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {list.map((x) => (
            <SecretCard
              key={x.key}
              secret={x}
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
          ))}
        </div>
      )}
    </>
  );
}
