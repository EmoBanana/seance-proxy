import type { Config } from "./env";
import { secretsFromVault, vaultFolderFor } from "./seed";
import type { Store } from "./store";
import type { Person } from "./types";
import { loadVault, type FileObserver, type VaultHandle } from "./vault/policy";

export interface VaultStatus {
  jack: string;
  folder: string;
  state: "ok" | "none" | "error";
  /** "No vault policy" when the folder has no vault-policy.json. */
  label: string;
  error?: string;
  /** Only when the policy is valid. */
  counts?: { modelFiles: number; codeOnlyFiles: number; secrets: number; questions: number };
}

export interface VaultRegistry {
  /** The vault of a team jack, loaded fresh so an owner's edits apply at once. Undefined for people. */
  get(jack: string): Promise<VaultHandle | undefined>;
  statuses(): Promise<VaultStatus[]>;
  /** Re-reads every policy and updates the declared secrets (keeping what has been revealed). */
  syncSecrets(): Promise<void>;
}

export function createVaults(config: Config, store: Store, observer?: FileObserver): VaultRegistry {
  const teams = (): Person[] => store.people().filter((p) => p.answeredBy === "vault");
  const folderOf = (p: Person) => vaultFolderFor(config, store.settings(), p);

  return {
    async get(jack) {
      const p = teams().find((t) => t.jack === jack);
      const folder = p && folderOf(p);
      return folder ? loadVault(folder, observer) : undefined;
    },
    async statuses() {
      const out: VaultStatus[] = [];
      for (const p of teams()) {
        const folder = folderOf(p);
        if (!folder) continue;
        const v = await loadVault(folder);
        out.push({
          jack: p.jack,
          folder: v.folder,
          state: v.status.state,
          label: v.status.state === "none" ? "No vault policy" : v.status.state === "ok" ? "Vault policy valid" : "Vault policy error",
          ...(v.status.state === "error" ? { error: v.status.error } : {}),
          ...(v.status.state === "ok"
            ? { counts: { modelFiles: v.status.policy.modelReads.length, codeOnlyFiles: v.status.policy.codeOnly.length, secrets: v.status.policy.secrets.length, questions: v.status.policy.questions.length } }
            : {}),
        });
      }
      return out;
    },
    async syncSecrets() {
      const declared: Record<string, import("../core/types").Secret> = {};
      for (const p of teams()) {
        const folder = folderOf(p);
        if (folder) for (const s of await secretsFromVault(folder, p.jack)) declared[s.key] = s;
      }
      await store.update((s) => ({ state: { ...s, secrets: declared }, result: undefined }));
    },
  };
}
