import { nameOf } from "./format";
import type { Approval, Jack, LineView } from "./types";

/** Requests the viewer may decide: requested lines to a jack they own. */
export const decidable = (requests: readonly LineView[], owns: readonly string[]): LineView[] => requests.filter((r) => r.status === "REQUESTED" && owns.includes(r.to));

/** "Ana asks to ring FinOps and is waiting for an owner." Null when nothing waits for the viewer. */
export function bannerText(requests: readonly LineView[], approvals: readonly Approval[], jacks: readonly Jack[] | undefined): string | null {
  const total = requests.length + approvals.length;
  if (total === 0) return null;
  const first = requests[0];
  if (first) {
    const lead = `${nameOf(jacks, first.from)} asks to ring ${nameOf(jacks, first.to)}`;
    return total === 1 ? `${lead} and is waiting for an owner.` : `${lead}, and ${total - 1} more ${total - 1 === 1 ? "is" : "are"} waiting at the exchange.`;
  }
  const a = approvals[0]!;
  const lead = `${nameOf(jacks, a.from)} asks your familiar a question`;
  return total === 1 ? `${lead} and is waiting for your answer.` : `${lead}, and ${total - 1} more ${total - 1 === 1 ? "is" : "are"} waiting for you.`;
}

/** The title of a request card: "Ana asks to ring FinOps". */
export const requestTitle = (line: Pick<LineView, "from" | "to">, jacks: readonly Jack[] | undefined): string => `${nameOf(jacks, line.from)} asks to ring ${nameOf(jacks, line.to)}`;

/** Words for the replies a caller would hear: "YES or NO", "A, B or C". */
export const hearing = (answers: readonly string[]): string => (answers.length <= 1 ? (answers[0] ?? "") : `${answers.slice(0, -1).join(", ")} or ${answers[answers.length - 1]}`);
