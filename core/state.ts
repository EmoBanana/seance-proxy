import { appendTicket } from "./audit";
import type { CallRecord, Line, State } from "./types";

export function withTicket(state: State, type: string, payload: unknown, at: number): State {
  return { ...state, chain: appendTicket(state.chain, type, payload, at) };
}

export function withLine(state: State, line: Line): State {
  return { ...state, lines: { ...state.lines, [line.id]: line } };
}

export function withCall(state: State, id: string, record: CallRecord): State {
  return { ...state, calls: { ...state.calls, [id]: record } };
}

/** True when `actor` is the jack itself or one of its owners. */
export function isOwnerOf(state: State, jackId: string, actor: string): boolean {
  return actor === jackId || (state.jacks[jackId]?.owners?.includes(actor) ?? false);
}
