import type { Decision, Evidence, TicketReason } from "../core/types";

/** Who answers a jack's calls. */
export type AnsweredBy = "vault" | "familiar" | "none";

export interface Person {
  jack: string;
  name: string;
  kind: "person" | "team";
  answeredBy: AnsweredBy;
  /** Vault folder, relative to the repo root (teams only). */
  vault?: string;
  tags?: string[];
  /** Optional board panel the jack is shown on (the UI groups by kind when absent). */
  panel?: string;
  slackUserId?: string;
}

export interface Settings {
  /** Overrides the vault folder per team jack: a folder in the repo or any folder outside it (local mode only). */
  vaultFolders: Record<string, string>;
  /** Optional link template with {owner} and {question}. */
  accessRequestUrl?: string;
  /** Slack user ID to jack, on top of people.json. */
  slackUsers: Record<string, string>;
}

export interface JurorVerdict {
  verdict: "OK" | "SUSPICIOUS";
  reason: string;
  by: "rules" | "model";
}

/** What answered a call. Joined into audit and call views; copied into the ticket payload when possible. */
export interface AnswerInfo {
  /** "gemma4:26b", "gemma-4-26b-a4b-it", another model name, "rules" or "code". */
  agent?: string;
  /** The agent that parsed the question. */
  parser?: string;
  quota?: boolean;
  juror?: JurorVerdict;
}

export interface Routes {
  requestLine: string;
  accessRequest?: string;
  /** Plain words when no access-request link is configured. */
  hint?: string;
}

export type CallStatus = "ANSWERED" | "REFUSED" | "PENDING";

/** Where a call came from: the Slack bot, the web app, or an agent through the MCP server (`mcp/`). */
export const CALL_SOURCES = ["slack", "web", "mcp"] as const;
export type CallSource = (typeof CALL_SOURCES)[number];

/** One call to one target. Holds the question and the outcome; never vault content. */
export interface CallResult {
  id: string;
  /** Dedupe key: source:sourceRef:target. */
  ref: string;
  source: CallSource;
  from: string;
  to: string;
  text: string;
  topic?: string;
  decision: Decision | "CONNECT";
  status: CallStatus;
  /** The value delivered, or the fixed sealed reply. */
  value?: string;
  reply?: string;
  chargedMillibits: number;
  bits: string;
  bitsLeft?: string;
  lineId?: string;
  agent?: string;
  parser?: string;
  quota?: boolean;
  juror?: JurorVerdict;
  routes?: Routes;
  /** Why a POSSESSED call was refused: labels only (FLOOR, PROBE), never ticket evidence. */
  reasons?: TicketReason[];
  answerable?: string[];
  /** What a quote question was missing (rules agent). */
  missing?: string[];
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface QueuedCall {
  callId: string;
  jack: string;
  kind: "familiar" | "approval";
  queuedAt: number;
  expiresAt?: number;
  /** For kind "approval": the answer waiting for the owner. Server-side only. */
  proposed?: { value: string; evidence: Evidence[] };
}
