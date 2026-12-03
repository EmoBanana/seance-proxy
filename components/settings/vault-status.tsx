import { plural } from "@/lib/format";
import type { VaultStatusView } from "@/lib/types";

export function vaultLine(v: VaultStatusView): { text: string; tone: "ok" | "warn" | "bad" } {
  if (v.state === "none") return { text: "No vault policy: reading every file", tone: "warn" };
  if (v.state === "error") return { text: v.error ?? "Vault policy error", tone: "bad" };
  const c = v.counts;
  return { text: c ? `Policy OK: ${plural(c.modelFiles, "model file")}, ${plural(c.codeOnlyFiles, "code-only file")}, ${plural(c.secrets, "secret")}, ${plural(c.questions, "question")}` : "Policy OK", tone: "ok" };
}

const TONE = { ok: "text-ecto", warn: "text-amber", bad: "text-possessed-text" } as const;

export function VaultList({ vaults, names, showPaths }: { vaults: VaultStatusView[]; names: (jack: string) => string; showPaths: boolean }) {
  return (
    <ul className="space-y-3" aria-label="Vault folders">
      {vaults.map((v) => {
        const l = vaultLine(v);
        return (
          <li key={v.jack} data-testid="vault-row" data-jack={v.jack}>
            <p className="text-sm font-medium text-parchment">
              {names(v.jack)}
              {showPaths && v.folder && <span className="ml-2 font-mono text-xs text-muted">{v.folder}</span>}
            </p>
            <p className={`text-sm ${TONE[l.tone]}`} data-testid="vault-status" data-tone={l.tone}>
              {l.text}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
