import { describe, expect, it } from "vitest";
import { kindOf, matches, prevHashes, sealOf, toCsv } from "./audit";
import type { TicketRow } from "./types";

const t = (seq: number, decision: string, over: Partial<TicketRow> = {}): TicketRow => ({ seq, at: Date.UTC(2026, 11, 2, 9, 0, 0), type: decision, decision, chargedMillibits: 0, bits: "0.00", hash: `${seq}`.repeat(64).slice(0, 64), ...over });

describe("audit log", () => {
  it("sorts decisions into replies, refusals, sealed and line changes", () => {
    expect(["DELIVERED", "REPEAT", "REFUSED_FLOOR", "NOT_ANSWERABLE", "SEALED", "LINE_OPENED", "RESEALED", "CONNECT"].map((d) => kindOf({ decision: d }))).toEqual(["reply", "reply", "refusal", "refusal", "sealed", "change", "change", "other"]);
    expect(matches("all", { decision: "CONNECT" })).toBe(true);
    expect(matches("refusal", { decision: "DELIVERED" })).toBe(false);
  });
  it("writes a seal as 3f9a…c21e and finds the one before it", () => {
    expect(sealOf("3f9a0000000000000000000000000000000000000000000000000000000cc21e")).toBe("3f9a…c21e");
    const all = [t(1, "DELIVERED"), t(2, "SEALED")];
    expect(prevHashes(all).get(2)).toBe(all[0]!.hash);
    expect(prevHashes(all).get(1)).toBe("");
  });
  it("exports the rows as CSV, quoting commas and defusing formulas", () => {
    const all = [t(1, "DELIVERED", { value: "NO", bits: "1.00", agent: "code", lineId: "l1", source: "mcp" }), t(2, "DELIVERED", { value: "=HYPERLINK(1)", lineId: "l2" })];
    const csv = toCsv(all, all, (id) => (id === "l1" ? "Ben → FinOps, tools" : undefined));
    const rows = csv.trim().split("\r\n");
    expect(rows[0]).toBe("seq,time,via,decision,line,answer,bits,agent,hash,previous hash");
    expect(rows[1]).toContain(',mcp,DELIVERED,"Ben → FinOps, tools",NO,1.00,code');
    expect(rows[2]).toContain(",,DELIVERED,");
    expect(rows[2]).toContain("'=HYPERLINK(1)");
    expect(rows[2]!.endsWith(all[0]!.hash)).toBe(true);
  });
});
