import type { Mode } from "./types";

export interface ViewerOption {
  id: string;
  label: string;
}

/** The "Viewing as" options from the feature text. Admin exists only in local mode. */
export const VIEWERS: ViewerOption[] = [
  { id: "admin", label: "Admin" },
  { id: "@ana", label: "Ana" },
  { id: "@ben", label: "Ben" },
  { id: "@wenn", label: "Wenn" },
  { id: "@finops", label: "FinOps" },
  { id: "@secops", label: "SecOps" },
];

export const STORAGE_KEY = "seance.viewer";

export const viewersFor = (mode: Mode | undefined): ViewerOption[] => (mode === "sandbox" ? VIEWERS.filter((v) => v.id !== "admin") : VIEWERS);

export const viewerLabel = (id: string): string => VIEWERS.find((v) => v.id === id)?.label ?? id;

/** A stored choice is only used when it is a known option and (in sandbox) not admin. */
export function usableViewer(stored: string | null | undefined, mode: Mode | undefined): string | undefined {
  if (!stored) return undefined;
  if (!VIEWERS.some((v) => v.id === stored)) return undefined;
  if (mode === "sandbox" && stored === "admin") return undefined;
  return stored;
}
