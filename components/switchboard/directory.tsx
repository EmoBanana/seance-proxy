"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { COLOR, lampOf } from "@/lib/board";
import { plural } from "@/lib/format";
import { LinesTable } from "@/components/lines/lines-table";
import { Button } from "@/components/ui/button";
import type { Approval, Jack, LineView, SettingsView, VaultStatusView } from "@/lib/types";

/** "2 files the model reads · 1 code-only file · 4 secrets". */
export function answersFrom(j: Pick<Jack, "answeredBy" | "name">, v: VaultStatusView | undefined): string {
  if (j.answeredBy === "familiar") return `Séance Familiar drafts the reply. ${j.name} approves each one.`;
  if (!v) return "Checking the vault…";
  if (v.state === "none") return "No vault policy: reading every file";
  if (v.state === "error") return v.error ?? "Vault policy error";
  const c = v.counts;
  return c ? `${plural(c.modelFiles, "file")} the model reads · ${plural(c.codeOnlyFiles, "code-only file")} · ${plural(c.secrets, "secret")}` : "Policy OK";
}

export interface DirectoryProps {
  agents: readonly Jack[];
  jacks: readonly Jack[];
  lines: readonly LineView[];
  approvals: readonly Approval[];
  owns: readonly string[];
  settings: SettingsView | undefined;
  onOpen(line: LineView): void;
  onClose(id: string): void;
  onRelease(id: string): void;
  onPatch(jack: string): void;
}

/** "Who may ring whom": per jack a header row, then its lines. */
export function Directory({ agents, jacks, lines, approvals, owns, settings, onOpen, onClose, onRelease, onPatch }: DirectoryProps) {
  const sealed = settings?.sealed;
  return (
    <section id="directory" aria-labelledby="dir-title" className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-card p-7">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <span className="eyebrow !tracking-[0.18em]">Whitelists · the directory</span>
          <h2 id="dir-title" className="m-0 font-display text-[32px] font-normal leading-[1.1] text-parchment">
            Who may ring whom
          </h2>
        </div>
        <Button asChild variant="secondary">
          <Link href="/agents/new">
            <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2.6} />
            Plug in an agent
          </Link>
        </Button>
      </div>
      {agents.length === 0 && <p className="m-0 text-sm text-body">No lines yet. Number, please?</p>}
      <div className="flex flex-col gap-3.5">
        {agents.map((a, i) => {
          const mine = lines.filter((l) => l.to === a.id);
          const lamp = COLOR[lampOf(a.id, lines, approvals)];
          const terms = [...(sealed?.byJack[a.id] ?? [])];
          return (
            <section key={a.id} data-testid="directory-jack" data-jack={a.id} aria-label={`${a.name} lines`} className="rounded-xl border border-line bg-row p-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-3">
                <div className="flex min-w-[140px] flex-[1_1_140px] items-center gap-3">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: lamp, boxShadow: `0 0 10px ${lamp}` }} />
                  <span className="flex flex-col gap-0.5">
                    <h3 className="m-0 font-engraved text-xl font-bold tracking-[0.06em] text-gilt">{a.name}</h3>
                    <span className="text-xs text-muted">{a.answeredBy === "familiar" ? "Familiar" : "Vault"}</span>
                  </span>
                </div>
                <div className="flex min-w-[240px] flex-[2_1_240px] flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Answers from</span>
                  <span className="text-sm leading-normal text-parchment">{answersFrom(a, settings?.vaults.find((v) => v.jack === a.id))}</span>
                </div>
                <div className="flex min-w-[150px] flex-[1_1_150px] flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Sealed here</span>
                  <span className="text-sm leading-normal text-parchment">{terms.length ? terms.join(", ") : "House list only"}</span>
                </div>
                <Button variant="secondary" onClick={() => onPatch(a.id)}>
                  <span>
                  Patch a caller{" "}
                  <span className="sr-only">to {a.name}</span>
                </span>
                </Button>
              </div>
              <LinesTable lines={mine} jacks={jacks} owns={owns} showHead={i === 0} emptyText={`No callers are whitelisted on ${a.name} yet.`} onOpen={onOpen} onClose={onClose} onRelease={onRelease} />
            </section>
          );
        })}
      </div>
      <p className="m-0 text-sm leading-relaxed text-muted">
        The house list is sealed on every jack: {sealed?.everyone.length ? sealed.everyone.join(", ") : "layoffs, salaries, investigations and the like"}. A question that touches one always gets the same reply, whether or not anything exists:{" "}
        <span className="font-typewriter text-parchment">“Can neither confirm nor deny.”</span>{" "}
        <Link href="/settings" className="inline-flex min-h-11 items-center font-semibold">
          Edit the house list
        </Link>
      </p>
    </section>
  );
}
