import { appendTicket } from "../core/audit";
import type { State } from "../core/types";

/**
 * Adds fields (agent, parser, quota, juror) to the ticket the engine just appended. The newest ticket is rebuilt with
 * `appendTicket` from the same inputs plus the extras, so the SHA-256 chain still verifies and the hash covers them.
 * Call it in the same step as the engine call, before any other ticket exists after it.
 */
export function annotateTip(state: State, extras: Record<string, unknown>): State {
  const last = state.chain[state.chain.length - 1];
  const clean = Object.fromEntries(Object.entries(extras).filter(([, v]) => v !== undefined));
  if (!last || Object.keys(clean).length === 0) return state;
  const payload = { ...(last.payload as Record<string, unknown>), ...clean };
  return { ...state, chain: appendTicket(state.chain.slice(0, -1), last.type, payload, last.at) };
}
