import { describe, expect, it } from "vitest";
import { approveLine, declineLine, openLine, requestLine } from "../lines";
import { emptyState } from "../types";
import type { LineDraft, State } from "../types";

const base = (): State => ({
  ...emptyState(),
  jacks: { "@finops": { id: "@finops", name: "FinOps", kind: "team", owners: ["@finops", "@cfo"] } },
  sealed: { everyone: ["layoff"], byJack: { "@finops": ["investigation"] } },
});
const draft = (over: Partial<LineDraft> = {}): LineDraft => ({
  id: "L1",
  from: "@ana",
  to: "@finops",
  topics: ["tools"],
  allowedAnswers: ["YES", "NO", "MAYBE"],
  budgetMillibits: 6000,
  reason: "Planning a renewal",
  ...over,
});
const requested = (): State => {
  const r = requestLine(base(), draft(), "@ana", 100);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe("requestLine", () => {
  it("creates a REQUESTED line with requester and reason", () => {
    const r = requestLine(base(), draft(), "@ana", 100);
    expect(r.ok && r.line).toMatchObject({ status: "REQUESTED", requestedBy: "@ana", reason: "Planning a renewal" });
  });

  it("only the asker can request", () => {
    const s = base();
    for (const who of ["@ben", "@finops", "@cfo"]) {
      const r = requestLine(s, draft(), who, 100);
      expect(r).toMatchObject({ ok: false, reason: "NOT_REQUESTER" });
      expect(r.state).toBe(s);
    }
  });

  it("limits the reason to 200 characters", () => {
    expect(requestLine(base(), draft({ reason: "x".repeat(200) }), "@ana", 1).ok).toBe(true);
    expect(requestLine(base(), draft({ reason: "x".repeat(201) }), "@ana", 1).ok).toBe(false);
  });

  it("refuses sealed topics, from everyone's list and the target's list", () => {
    expect(requestLine(base(), draft({ topics: ["tools", "layoffs"] }), "@ana", 1)).toMatchObject({ ok: false, reason: "SEALED_TOPIC" });
    expect(requestLine(base(), draft({ topics: ["investigations"] }), "@ana", 1).ok).toBe(false);
    expect(requestLine(base(), draft({ to: "@wenn", topics: ["investigations"] }), "@ana", 1).ok).toBe(true);
  });
});

describe("approveLine", () => {
  it("lets the target or an owner approve, recording who and when and starting a fresh window", () => {
    for (const who of ["@finops", "@cfo"]) {
      const r = approveLine(requested(), "L1", who, {}, 5000);
      expect(r.ok && r.line).toMatchObject({ status: "OPEN", approvedBy: who, approvedAt: 5000, windowStart: 5000, spentMillibits: 0 });
    }
  });

  it("refuses anyone else and leaves the state unchanged", () => {
    const s = requested();
    for (const who of ["@ana", "@ben", "@wenn"]) {
      const r = approveLine(s, "L1", who, {}, 5000);
      expect(r).toMatchObject({ ok: false, reason: "NOT_OWNER" });
      expect(r.state).toBe(s);
    }
  });

  it("applies tightening changes", () => {
    const r = approveLine(requested(), "L1", "@finops", { allowedAnswers: ["YES", "NO"], budgetMillibits: 2000, askFirst: true }, 1);
    expect(r.ok && r.line).toMatchObject({ allowedAnswers: ["YES", "NO"], budgetMillibits: 2000, askFirst: true });
  });

  it.each([
    ["one answer left", { allowedAnswers: ["YES"] }],
    ["a new answer", { allowedAnswers: ["YES", "NO", "LATER"] }],
    ["a larger budget", { budgetMillibits: 6001 }],
    ["a negative budget", { budgetMillibits: -1 }],
    ["a fractional budget", { budgetMillibits: 10.5 }],
  ])("refuses a change that is not tightening: %s", (_n, changes) => {
    const s = requested();
    const r = approveLine(s, "L1", "@finops", changes, 1);
    expect(r).toMatchObject({ ok: false, reason: "NOT_TIGHTENING" });
    expect(r.state).toBe(s);
  });

  it("cannot turn ask-first off", () => {
    const s = requestLine(base(), draft({ askFirst: true }), "@ana", 1);
    if (!s.ok) throw new Error();
    expect(approveLine(s.state, "L1", "@finops", { askFirst: false }, 2).ok).toBe(false);
    expect(approveLine(s.state, "L1", "@finops", { askFirst: true }, 2).ok).toBe(true);
  });

  it("only approves REQUESTED lines and refuses lines that became sealed", () => {
    const opened = approveLine(requested(), "L1", "@finops", {}, 1);
    if (!opened.ok) throw new Error();
    expect(approveLine(opened.state, "L1", "@finops", {}, 2)).toMatchObject({ ok: false, reason: "NOT_REQUESTED" });
    const sealedLater: State = { ...requested(), sealed: { everyone: ["tools"], byJack: {} } };
    expect(approveLine(sealedLater, "L1", "@finops", {}, 2)).toMatchObject({ ok: false, reason: "SEALED_TOPIC" });
    expect(approveLine(base(), "nope", "@finops", {}, 2).ok).toBe(false);
  });
});

describe("declineLine", () => {
  it("closes a requested line for the owner only", () => {
    const s = requested();
    expect(declineLine(s, "L1", "@ben", 1).state).toBe(s);
    const r = declineLine(s, "L1", "@cfo", 1);
    expect(r.ok && r.line.status).toBe("CLOSED");
  });
});

describe("openLine", () => {
  it("lets the target or its owners open a line directly", () => {
    for (const who of ["@finops", "@cfo"]) expect(openLine(base(), draft(), who, 10).ok).toBe(true);
  });

  it("refuses anyone else and leaves the state unchanged", () => {
    const s = base();
    for (const who of ["@ana", "@ben"]) {
      const r = openLine(s, draft(), who, 10);
      expect(r).toMatchObject({ ok: false, reason: "NOT_OWNER" });
      expect(r.state).toBe(s);
    }
  });

  it("refuses sealed topics", () => {
    expect(openLine(base(), draft({ topics: ["layoff plans"] }), "@finops", 10)).toMatchObject({ ok: false, reason: "SEALED_TOPIC" });
  });
});
