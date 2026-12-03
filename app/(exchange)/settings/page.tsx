"use client";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { AccessLinkSection, DemoControls, SlackMapSection, VaultFolderEditor } from "@/components/settings/local-sections";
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
    <section aria-labelledby={id} className={cn("flex min-w-0 flex-col gap-3.5 rounded-[18px] border border-line bg-card p-[26px]", className)}>
      <h2 id={id} className="engraved m-0 text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

const RULES = [
  ["Answer cache", "A repeated question gets the same reply and costs no bits."],
  ["Owner receipts", "Owners get a receipt for every reply and refusal on their jacks."],
  ["Possess on a floor refusal", "A line whose questions keep closing in on a floor hangs up and goes to the crypt."],
] as const;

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
      <PageHeader eyebrow="Settings · the operator's desk" title="Behind the board" intro={local ? "House rules for the whole exchange: which spirit parses the questions, what is sealed everywhere, and where callers go when the answer is no." : "House rules for the whole exchange. In the sandbox they are read-only: which spirit parses the questions, what is sealed everywhere, and where callers go when the answer is no."} />
      {!cfg || !st ? (
        <p className="m-0 text-sm text-body">{settings.error ? "The switchboard is unreachable." : "Opening the control room…"}</p>
      ) : (
        <>
          <Section id="s-model" title="The spirit model" className="walnut border-line-strong">
            <p className="m-0 max-w-[680px] text-sm leading-relaxed text-body">Whichever you pick, it only turns a question into blanks to fill and reads files marked Model reads. It never sees a code-only file or a figure.</p>
            <ModelDial model={s.model} />
            <ModelSection model={s.model} {...(quota !== undefined ? { quotaLeftToday: quota } : {})} onTest={(t) => wrap(() => s.api.modelTest(t))()} />
            <p className="m-0 flex items-start gap-2.5 rounded-[10px] border border-line bg-card px-3.5 py-3 text-[13px] leading-relaxed text-body">
              <Lock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brass-light" />
              API keys live in the server's environment variables. There is no field for them on this page, on purpose.
            </p>
          </Section>

          <div className="flex flex-wrap items-stretch gap-6">
            <Section id="s-rules" title="House rules" className="flex-[1_1_420px]">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {RULES.map(([t, c]) => (
                  <li key={t} className="flex items-center justify-between gap-4 border-b border-[#2E1F15] py-3">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[15px] font-semibold text-parchment">{t}</span>
                      <span className="text-[13px] leading-normal text-muted">{c}</span>
                    </span>
                    <span className="shrink-0 rounded-full border border-ecto px-3 py-1 text-xs font-bold uppercase tracking-[0.08em] text-ecto">Always on</span>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-[13px] text-muted">These are read-only: the rules engine enforces them for every line.</p>
            </Section>

            <Section id="s-access" title="When the answer is no" className="flex-[1_1_420px]">
              <p className="m-0 text-sm leading-relaxed text-body">Some gaps are on purpose. When a question isn't on any tag, the caller gets a polite refusal and a link to ask for access the proper way.</p>
              <AccessLinkSection key={cfg.accessRequestUrl ?? ""} value={cfg.accessRequestUrl} source={cfg.accessRequestSource} editable={local && isAdmin} onSave={(v) => put({ accessRequestUrl: v }).then(() => undefined)} />
              <div className="slip flex flex-col gap-1.5 rounded-lg px-[18px] py-4 shadow-none">
                <span className="font-engraved text-[13px] font-bold tracking-[0.16em] text-ink-brown">What the caller sees</span>
                <span className="font-typewriter text-[15px] leading-relaxed">Ask FinOps to open a line, or use your normal access request.</span>
                <span className="font-typewriter text-[13px] text-ink-brown">{cfg.accessRequestUrl ? "Request access · opens your access form" : "No access form is set, so only the line request is offered."}</span>
              </div>
            </Section>
          </div>

          <Section id="s-sealed" title="Sealed on every jack">
            <SealedSection
              key={JSON.stringify(cfg.sealed)}
              sealed={cfg.sealed}
              editable={local && isAdmin}
              names={names}
              teams={st.jacks.filter((j) => j.kind === "team").map((j) => j.id)}
              onSave={(next) => put({ sealed: next }).then(() => undefined)}
            />
          </Section>

          <Section id="s-vaults" title="Vaults">
            <VaultList vaults={cfg.vaults} names={names} showPaths={local} />
            {local && cfg.vaults.map((v) => <VaultFolderEditor key={v.jack} jack={v.jack} folder={v.folder ?? ""} onSave={(jack, folder) => put({ vaultFolders: { [jack]: folder } }).then(() => undefined)} />)}
          </Section>

          {local && (
            <Section id="s-slack" title="Slack">
              {isAdmin ? (
                <SlackMapSection key={JSON.stringify(cfg.slackUsers)} mapping={cfg.slackUsers} people={st.jacks.filter((j) => j.kind === "person")} onSave={(next) => put({ slackUsers: next }).then(() => undefined)} />
              ) : (
                <p className="m-0 text-sm text-body">Only Admin can change the Slack mapping. Switch Viewing as to Admin.</p>
              )}
            </Section>
          )}

          <Section id="s-demo" title="Sandbox controls" className="border-dashed border-brass">
            <p className="m-0 text-sm leading-relaxed text-body">Reset reseeds the sample data. Advance moves the clock one week. Both need the admin token.</p>
            <DemoControls onReset={(t) => wrap(() => s.api.demoReset(t))().then(() => undefined)} onAdvance={(t) => wrap(() => s.api.demoAdvance(t))().then(() => undefined)} />
          </Section>
        </>
      )}
    </>
  );
}
