import type { Jack, Mode } from "./types";

export interface ViewerOption {
  id: string;
  label: string;
}

export const STORAGE_KEY = "seance.viewer";

/** The "Viewing as" options come from the jacks: people first (state order), then teams, then Admin in local mode only. */
export function viewerOptions(jacks: readonly Jack[] | undefined, mode: Mode | undefined): ViewerOption[] {
  const list = jacks ?? [];
  const out: ViewerOption[] = [...list.filter((j) => j.kind === "person"), ...list.filter((j) => j.kind === "team")].map((j) => ({ id: j.id, label: j.name }));
  if (mode === "local") out.push({ id: "admin", label: "Admin" });
  return out;
}

/**
 * A stored choice is kept while it is a known jack (or admin in local mode). Until the jacks have loaded there is nothing
 * to check it against, so it is kept as it is (except admin in sandbox, when the mode is known).
 */
export function usableViewer(stored: string | null | undefined, jacks: readonly Jack[] | undefined, mode: Mode | undefined): string | undefined {
  if (!stored) return undefined;
  if (stored === "admin") return mode === "sandbox" ? undefined : stored;
  if (!jacks) return stored;
  return jacks.some((j) => j.id === stored) ? stored : undefined;
}

/** The viewer to show when nothing usable is stored: the server's default if it is an option, else the first person. */
export function defaultViewer(serverDefault: string | undefined, options: readonly ViewerOption[]): string | undefined {
  if (serverDefault && options.some((o) => o.id === serverDefault)) return serverDefault;
  return options[0]?.id;
}
