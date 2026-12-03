import { SEALED_TEXT, type CallResult } from "./types";

export type Tone = "teal" | "amber" | "red" | "slate" | "muted";
export interface Chip {
  label: string;
  tone: Tone;
  /** One plain sentence for a tooltip or screen reader. */
  help: string;
}

/** Decision (and status) to the chip text and tone. See the table in design.md. */
export function decisionChip(r: Pick<CallResult, "decision" | "status">): Chip {
  switch (r.decision) {
    case "DELIVERED":
      return { label: "Answered", tone: "teal", help: "An allowed answer was delivered." };
    case "REPEAT":
    case "DUPLICATE":
      return { label: "Repeat", tone: "muted", help: "Same question, same data: no new information, no bits." };
    case "ALREADY_KNOWN":
      return { label: "Already known", tone: "muted", help: "Anyone could already know this from earlier answers: no bits." };
    case "CONNECT":
      return r.status === "PENDING" ? { label: "Ringing", tone: "amber", help: "Waiting for an answer." } : { label: "Not answering", tone: "muted", help: "Nobody answered." };
    case "PENDING_APPROVAL":
    case "LINE_PENDING":
      return { label: "Pending approval", tone: "amber", help: "Waiting for the owner to approve." };
    case "NOT_ANSWERABLE":
      return { label: "Not answerable", tone: "muted", help: "This line cannot answer that question." };
    case "REFUSED_FLOOR":
      return { label: "Refused · floor", tone: "red", help: "Any answer would pin the figure tighter than the owner allows." };
    case "SEALED":
      return { label: "Sealed", tone: "muted", help: "A sealed subject: neither confirm nor deny." };
    case "TOPIC_BLOCKED":
      return { label: "Topic blocked", tone: "muted", help: "The line does not cover this topic." };
    case "DEAD_LINE":
      return { label: "Dead", tone: "slate", help: "Out of bits until the weekly refill." };
    case "POSSESSED":
      return { label: "Possessed", tone: "red", help: "Quarantined: suspicious questions." };
    case "NOT_ANSWERING":
    case "REJECTED_VALUE":
      return { label: "Not answering", tone: "muted", help: "The owner did not answer." };
    case "NO_LINE":
      return { label: "No line", tone: "muted", help: "There is no line from the asker to this target." };
    case "CLOSED":
      return { label: "Closed", tone: "slate", help: "The line is closed." };
    default:
      return { label: String(r.decision), tone: "muted", help: "" };
  }
}

export const REFUSALS = new Set(["NO_LINE", "LINE_PENDING", "NOT_ANSWERABLE", "REFUSED_FLOOR"]);
export const isRefusal = (r: Pick<CallResult, "decision">): boolean => REFUSALS.has(r.decision);

const ZERO_BIT = new Set(["REPEAT", "DUPLICATE", "ALREADY_KNOWN"]);
export const isZeroBit = (r: Pick<CallResult, "decision">): boolean => ZERO_BIT.has(r.decision);

/** Answered by plain code from a table: the model only translated the question. */
export const isComputed = (r: Pick<CallResult, "agent" | "value" | "decision">): boolean =>
  r.agent === "code" && r.value !== undefined && (r.decision === "DELIVERED" || isZeroBit(r));

export const COMPUTED_TIP = "The model only translated the question. Plain code read the file; the number never reached the model.";

/** Ink for a rubber stamp on parchment: delivered green, sealed brown, possessed and dead red, other refusals and waits amber. */
export const STAMP_INK = { green: "#0B5E41", amber: "#8A4B00", red: "#A3201A", brown: "#5A3E28" } as const;
export function stampInk(r: Pick<CallResult, "decision">): string {
  switch (r.decision) {
    case "DELIVERED":
    case "REPEAT":
    case "DUPLICATE":
    case "ALREADY_KNOWN":
      return STAMP_INK.green;
    case "SEALED":
      return STAMP_INK.brown;
    case "POSSESSED":
    case "DEAD_LINE":
    case "CLOSED":
      return STAMP_INK.red;
    default:
      return STAMP_INK.amber;
  }
}

export const isSealed = (r: Pick<CallResult, "decision">): boolean => r.decision === "SEALED";

export const isPending = (r: Pick<CallResult, "status">): boolean => r.status === "PENDING";

/** Line status chip. */
export type LineStatus = "REQUESTED" | "OPEN" | "DEAD" | "POSSESSED" | "CLOSED";
export function lineChip(status: LineStatus): Chip {
  switch (status) {
    case "OPEN":
      return { label: "Open", tone: "teal", help: "Calls can come through." };
    case "REQUESTED":
      return { label: "Pending approval", tone: "amber", help: "Waiting for the owner to approve." };
    case "DEAD":
      return { label: "Dead", tone: "slate", help: "Out of bits until Monday." };
    case "POSSESSED":
      return { label: "Possessed", tone: "red", help: "Quarantined: suspicious questions." };
    case "CLOSED":
      return { label: "Closed", tone: "slate", help: "No calls can come through." };
  }
}

export const REASON_LABEL = { FLOOR: "Floor", PROBE: "Probe" } as const;
export const REASON_HELP = {
  FLOOR: "Any answer would pin the figure tighter than the owner's floor.",
  PROBE: "Several narrowing questions in a short time.",
} as const;

export { SEALED_TEXT };
