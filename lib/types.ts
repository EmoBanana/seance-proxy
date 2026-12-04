// Shapes the UI reads from the Exchange API. Type-only imports from the server keep one source of truth and add nothing to the bundle.
import type { LineView } from "@/server/api/lines";
import type { CallResult, CallSource } from "@/server/types";

export type { CallResult, CallSource, LineView };

export type Mode = "local" | "sandbox";

export interface Jack {
  id: string;
  name: string;
  kind: "person" | "team";
  answeredBy: "vault" | "familiar" | "none";
  tags: string[];
  /** Optional board panel (from data/people.json); the board groups by kind when absent. */
  panel?: string;
}

export interface Approval {
  callId: string;
  to: string;
  from: string;
  topic?: string;
  value?: string;
}

export interface StateView {
  mode: Mode;
  /** Changes whenever this exchange starts over (a new room, a reset, a server restart). Opaque. */
  epoch: string;
  viewer: string;
  now: number;
  jacks: Jack[];
  owns: string[];
  lines: LineView[];
  pendingCalls: CallResult[];
  requests: LineView[];
  approvals: Approval[];
  status: {
    model: { provider: "ollama" | "gemini" | "rules"; lastModel?: string; lastOk?: boolean };
    slack: { online: boolean };
    familiar: Record<string, boolean>;
    quotaLeftToday?: number;
  };
}

export interface ModelView {
  provider: "ollama" | "gemini" | "rules";
  model: string;
  fallbackModel?: string;
  status: "ok" | "rules" | "down" | "unknown";
  quotaLeftToday?: number;
  quotaExhausted?: boolean;
}

export interface Narrowing {
  at: number;
  from: string;
  lineId?: string;
  bits: string;
  chargedMillibits: number;
}

export interface SecretView {
  key: string;
  label: string;
  owner: string;
  declared: { lo: number; hi: number };
  floor: number;
  anyoneCouldKnow: { lo: number; hi: number; size: number };
  revealedMillibits: number;
  revealedBits: string;
  maxBits: string;
  summary: string;
  narrowedBy: Narrowing[];
}

export interface TicketRow {
  seq: number;
  at: number;
  type: string;
  decision: string;
  from?: string;
  to?: string;
  topic?: string;
  value?: string;
  chargedMillibits: number;
  bits: string;
  hash: string;
  lineId?: string;
  reasons?: ("FLOOR" | "PROBE")[];
  evidence?: { file: string; locator: string; sha256: string }[];
  agent?: string;
  juror?: { verdict: string; reason: string; by: string };
  /** The channel that placed the call this ticket belongs to. */
  source?: CallSource;
}

export interface AuditView {
  verified: boolean;
  total: number;
  tickets: TicketRow[];
}

export interface VaultStatusView {
  jack: string;
  folder?: string;
  state: "ok" | "none" | "error";
  label: string;
  error?: string;
  counts?: { modelFiles: number; codeOnlyFiles: number; secrets: number; questions: number };
}

export interface SettingsView {
  mode: Mode;
  editable: boolean;
  accessRequestUrl: string | null;
  accessRequestSource: "setting" | "env" | null;
  sealed: { everyone: string[]; byJack: Record<string, string[]>; editable: boolean };
  vaults: VaultStatusView[];
  slackUsers: Record<string, string>;
}

export interface SealedConfigView {
  everyone: string[];
  byJack: Record<string, string[]>;
}

export const SEALED_TEXT = "Can neither confirm nor deny.";
