"use client";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { AccessLinkSection, AdminControls, SlackMapSection, VaultFolderEditor } from "@/components/settings/local-sections";
import { ModelDial } from "@/components/settings/model-dial";
import { ModelSection } from "@/components/settings/model-section";
import { SealedSection } from "@/components/settings/sealed-section";
import { VaultList } from "@/components/settings/vault-status";
import { friendly } from "@/lib/errors";
import { nameOf } from "@/lib/format";
import { useSeance } from "@/lib/seance-context";
import { usePoll } from "@/lib/use-poll";
import { cn } from "@/lib/utils";

function Section({ title, children, className, id }: { title: string; children: ReactNode; className?: string; id: string }) {
  return (
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-2.5 rounded-[14px] border border-line bg-card px-4 py-3.5", className)}>
      <h2 id={id} className="engraved m-0 text-base">
        {title}
      </h2>
      {children}
    </section>
  );
}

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
      <PageHeader eyebrow="The Desk · settings" title="Behind the board" intro="Which spirit reads the questions, what is sealed, and where a refusal leads." />
      {!cfg || !st ? (
        <p className="m-0 text-[13px] text-body">{settings.error ? "The switchboard is unreachable." : "Opening the control room…"}</p>
      ) : (
        <>
          <Section id="s-model" title="The model" className="walnut gap-3 border-line-strong">
            <ModelDial model={s.model} />
            <ModelSection model={s.model} {...(quota !== undefined ? { quotaLeftToday: quota } : {})} />
            <p className="m-0 text-[13px] text-body">Keys are never shown or entered here.</p>
          </Section>

          <Section id="s-sealed" title="Sealed subjects">
            <SealedSection
              key={JSON.stringify(cfg.sealed)}
              sealed={cfg.sealed}
              editable={local && isAdmin}
              names={names}
              teams={st.jacks.filter((j) => j.kind === "team").map((j) => j.id)}
              onSave={(next) => put({ sealed: next }).then(() => undefined)}
            />
          </Section>

          <Section id="s-access" title="When the answer is no">
            <AccessLinkSection key={cfg.accessRequestUrl ?? ""} value={cfg.accessRequestUrl} source={cfg.accessRequestSource} editable={local && isAdmin} onSave={(v) => put({ accessRequestUrl: v }).then(() => undefined)} />
          </Section>

          <details className="rounded-[14px] border border-line bg-card px-4">
            <summary className="min-h-9 cursor-pointer py-2 font-engraved text-base font-bold tracking-[0.06em] text-gilt">Advanced</summary>
            <div className="flex flex-col gap-3.5 pb-4">
              <Section id="s-demo" title="Demo controls" className="border-dashed border-brass">
                <AdminControls onTest={(t) => wrap(() => s.api.modelTest(t))()} onReset={(t) => wrap(() => s.api.demoReset(t))().then(() => undefined)} onAdvance={(t) => wrap(() => s.api.demoAdvance(t))().then(() => undefined)} />
              </Section>
              <div className="flex flex-col gap-3">
                <h3 className="m-0 text-sm font-bold text-parchment">Vaults</h3>
                <VaultList vaults={cfg.vaults} names={names} showPaths={local} />
                {local && cfg.vaults.map((v) => <VaultFolderEditor key={v.jack} jack={v.jack} folder={v.folder ?? ""} onSave={(jack, folder) => put({ vaultFolders: { [jack]: folder } }).then(() => undefined)} />)}
              </div>
              {local && (
                <div className="flex flex-col gap-3">
                  <h3 className="m-0 text-sm font-bold text-parchment">Slack mapping</h3>
                  {isAdmin ? (
                    <SlackMapSection key={JSON.stringify(cfg.slackUsers)} mapping={cfg.slackUsers} people={st.jacks.filter((j) => j.kind === "person")} onSave={(next) => put({ slackUsers: next }).then(() => undefined)} />
                  ) : (
                    <p className="m-0 text-[13px] text-body">Only Admin can change the Slack mapping. Switch Viewing as to Admin.</p>
                  )}
                </div>
              )}
            </div>
          </details>
        </>
      )}
    </>
  );
}
