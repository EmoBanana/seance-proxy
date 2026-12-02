"use client";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { AccessLinkSection, DemoControls, SlackMapSection, VaultFolderEditor } from "@/components/settings/local-sections";
import { ModelSection } from "@/components/settings/model-section";
import { SealedSection } from "@/components/settings/sealed-section";
import { VaultList } from "@/components/settings/vault-status";
import { Card, CardTitle } from "@/components/ui/card";
import { friendly } from "@/lib/errors";
import { nameOf } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card className="space-y-3">
    <CardTitle>{title}</CardTitle>
    {children}
  </Card>
);

export default function SettingsPage() {
  const s = useSeance();
  const st = s.state;
  const settings = usePoll((sig) => s.api.settings(sig), { key: `settings-page:${s.viewer ?? ""}`, everyMs: 5000, enabled: !!st });
  const cfg = settings.data;
  const local = cfg?.mode === "local";
  const isAdmin = s.viewer === "admin";
  const names = (j: string) => nameOf(st?.jacks, j);
  const wrap = <T,>(fn: () => Promise<T>) => async (): Promise<T> => {
    try {
      const r = await fn();
      settings.refresh();
      return r;
    } catch (e) {
      throw friendly(e);
    }
  };
  const put = (body: Record<string, unknown>) => wrap(() => s.api.putSettings(body))();
  const quota = st?.status.quotaLeftToday ?? s.model?.quotaLeftToday;

  return (
    <>
      <PageHeader title="Settings" subtitle={local ? "Models, vaults, sealed subjects and mappings." : "Read-only in the sandbox."} />
      {!cfg || !st ? (
        <p className="text-sm text-muted">{settings.error ? "The switchboard is unreachable." : "Opening the control room…"}</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          <Section title="Model">
            <ModelSection model={s.model} {...(quota !== undefined ? { quotaLeftToday: quota } : {})} onTest={(t) => wrap(() => s.api.modelTest(t))()} />
          </Section>
          <Section title="Vault folders">
            <VaultList vaults={cfg.vaults} names={names} showPaths={local} />
            {local &&
              cfg.vaults.map((v) => (
                <VaultFolderEditor key={v.jack} jack={v.jack} folder={v.folder ?? ""} onSave={(jack, folder) => put({ vaultFolders: { [jack]: folder } }).then(() => undefined)} />
              ))}
          </Section>
          <Section title="Sealed subjects">
            <SealedSection
              key={JSON.stringify(cfg.sealed)}
              sealed={cfg.sealed}
              editable={local && isAdmin}
              names={names}
              teams={st.jacks.filter((j) => j.kind === "team").map((j) => j.id)}
              onSave={(next) => put({ sealed: next }).then(() => undefined)}
            />
          </Section>
          <Section title="Access request link">
            <AccessLinkSection key={cfg.accessRequestUrl ?? ""} value={cfg.accessRequestUrl} source={cfg.accessRequestSource} editable={local && isAdmin} onSave={(v) => put({ accessRequestUrl: v }).then(() => undefined)} />
          </Section>
          {local && (
            <Section title="People ↔ Slack users">
              {isAdmin ? (
                <SlackMapSection key={JSON.stringify(cfg.slackUsers)} mapping={cfg.slackUsers} people={st.jacks.filter((j) => j.kind === "person")} onSave={(next) => put({ slackUsers: next }).then(() => undefined)} />
              ) : (
                <p className="text-sm text-muted">Only Admin can change the Slack mapping. Switch Viewing as to Admin.</p>
              )}
            </Section>
          )}
          <Section title="Demo controls">
            <p className="text-sm text-muted">Reset reseeds the sample data. Advance moves the clock one week. Both need the admin token.</p>
            <DemoControls
              onReset={(t) => wrap(() => s.api.demoReset(t))().then(() => undefined)}
              onAdvance={(t) => wrap(() => s.api.demoAdvance(t))().then(() => undefined)}
            />
          </Section>
        </div>
      )}
    </>
  );
}
