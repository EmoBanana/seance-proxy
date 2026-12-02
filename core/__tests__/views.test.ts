import { describe, expect, it } from "vitest";
import { appendTicket } from "../audit";
import { ADMIN, ticketForViewer } from "../views";
import { emptyState } from "../types";
import type { State, Ticket } from "../types";

const ev = [{ file: "q4-budget.csv", locator: "tools", sha256: "ab".repeat(32) }];
const state: State = {
  ...emptyState(),
  jacks: { "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops", "@cfo"] } },
};
const ticket = (payload: object): Ticket =>
  appendTicket([], "DELIVERED", { decision: "DELIVERED", chargedMillibits: 1585, value: "AT_RISK", evidence: ev, reasons: ["FLOOR"], ...payload }, 7)[0] as Ticket;

describe("ticketForViewer", () => {
  it("shows evidence to the target, its owners and admin", () => {
    for (const viewer of ["@finops", "@cfo", ADMIN]) {
      expect(ticketForViewer(ticket({ from: "@ben", to: "@finops" }), viewer, state).evidence).toEqual(ev);
    }
  });

  it("hides evidence from everyone else, including the asker", () => {
    for (const viewer of ["@ben", "@ana", "", "ADMIN"]) {
      const v = ticketForViewer(ticket({ from: "@ben", to: "@finops" }), viewer, state);
      expect(v.evidence).toBeUndefined();
      expect("evidence" in v).toBe(false);
    }
  });

  it("keeps decision, value, bits and reasons for everyone", () => {
    const v = ticketForViewer(ticket({ from: "@ben", to: "@finops" }), "@ben", state);
    expect(v).toMatchObject({ decision: "DELIVERED", value: "AT_RISK", chargedMillibits: 1585, bits: "1.58", reasons: ["FLOOR"] });
  });

  it("finds the target through the line when the payload has no `to`", () => {
    const s: State = { ...state, lines: { L1: { id: "L1", from: "@ben", to: "@finops", topics: [], allowedAnswers: [], budgetMillibits: 0, windowStart: 0, windowDays: 7, spentMillibits: 0, askFirst: false, status: "OPEN" } } };
    expect(ticketForViewer(ticket({ lineId: "L1" }), "@cfo", s).evidence).toEqual(ev);
    expect(ticketForViewer(ticket({ lineId: "L1" }), "@ben", s).evidence).toBeUndefined();
  });

  it("hides evidence when the target cannot be found, except from admin", () => {
    expect(ticketForViewer(ticket({}), "@finops", state).evidence).toBeUndefined();
    expect(ticketForViewer(ticket({}), ADMIN, state).evidence).toEqual(ev);
  });

  it("does not expose the raw payload", () => {
    expect(JSON.stringify(ticketForViewer(ticket({ from: "@ben", to: "@finops", text: "secret question" }), "@ben", state))).not.toContain("secret question");
  });
});
