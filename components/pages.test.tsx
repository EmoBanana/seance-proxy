// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Reason } from "@/lib/quarantine";
import type { SecretView, TicketRow, VaultStatusView } from "@/lib/types";
import { AuditTable, ChainBadge } from "./audit/audit-table";
import { QuarantineCard } from "./quarantine/quarantine-card";
import { SecretCard } from "./secrets/secret-card";
import { AccessLinkSection, AdminControls, SlackMapSection } from "./settings/local-sections";
import { ModelSection } from "./settings/model-section";
import { SEALED_NOTE, SealedSection } from "./settings/sealed-section";
import { VaultList, vaultLine } from "./settings/vault-status";
import { JACKS, fullText, line, result } from "./test-fixtures";
import { ModelDial, dialPosition } from "./settings/model-dial";

const tools: SecretView = {
  key: "finops.q4.tools.remaining_rm",
  label: "Tools budget left (Q4)",
  owner: "@finops",
  declared: { lo: 0, hi: 120000 },
  floor: 20000,
  anyoneCouldKnow: { lo: 25001, hi: 50000, size: 25000 },
  revealedMillibits: 2260,
  revealedBits: "2.26",
  maxBits: "2.58",
  summary: "",
  narrowedBy: [
    { at: Date.UTC(2026, 11, 2, 9, 1, 0), from: "@ben", lineId: "line-ben-finops", bits: "1.58", chargedMillibits: 1585 },
    { at: Date.UTC(2026, 11, 2, 9, 2, 0), from: "@ben", lineId: "line-ben-finops", bits: "1.58", chargedMillibits: 1585 },
  ],
};

describe("SecretCard", () => {
  const props = { secret: tools, jacks: JACKS, onReseal: async () => {} };

  it("shows the label, the revealed bar sentence and who narrowed it", () => {
    render(<SecretCard {...props} canReseal />);
    expect(screen.getByRole("heading", { name: "Tools budget left (Q4)" })).toBeInTheDocument();
    expect(screen.getByTestId("revealed-text")).toHaveTextContent("Anyone could know: RM25,001–50,000 · floor RM20,000 · 2.26 of 2.58 bits revealed");
    const rows = screen.getAllByTestId("narrowed-by");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/^Ben · 1\.58 bits · \d\d:\d\d$/);
    expect(rows[0]).not.toHaveTextContent("→");
  });

  it("says nothing has been revealed when nobody narrowed it", () => {
    render(<SecretCard {...props} secret={{ ...tools, narrowedBy: [] }} canReseal />);
    expect(screen.getByText(/Nobody yet/)).toBeInTheDocument();
  });

  it("Reseal asks for a confirmation first, and cancel does nothing", async () => {
    const onReseal = vi.fn(async () => {});
    render(<SecretCard {...props} onReseal={onReseal} canReseal />);
    await userEvent.click(screen.getByRole("button", { name: "Reseal" }));
    expect(onReseal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onReseal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Reseal" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, reseal" }));
    expect(onReseal).toHaveBeenCalledWith("finops.q4.tools.remaining_rm");
  });

  it("has no Reseal for a viewer who does not own the secret", () => {
    render(<SecretCard {...props} canReseal={false} />);
    expect(screen.queryByRole("button", { name: "Reseal" })).not.toBeInTheDocument();
  });

  it("shows the server's message when reseal fails", async () => {
    render(<SecretCard {...props} canReseal onReseal={async () => { throw new Error("Only the owner can do this."); }} />);
    await userEvent.click(screen.getByRole("button", { name: "Reseal" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, reseal" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the owner can do this.");
  });
});

describe("QuarantineCard", () => {
  const reasons: Reason[] = [
    { code: "FLOOR", text: "any answer would pin the tools budget tighter than RM20,000" },
    { code: "PROBE", text: "3 narrowing questions in 4 minutes" },
  ];
  const l = line({ id: "line-ben-finops", from: "@ben", status: "POSSESSED", topics: ["budget", "vendor"] });

  it("shows who, which line, the reasons in words and the juror note", () => {
    render(<QuarantineCard line={l} jacks={JACKS} reasons={reasons} jurorNote="Looks like binary search." canRelease onRelease={() => {}} />);
    expect(screen.getByRole("heading", { name: /Ben.*FinOps/ })).toBeInTheDocument();
    expect(screen.getByText("3 narrowing questions in 4 minutes")).toBeInTheDocument();
    expect(screen.getByText("any answer would pin the tools budget tighter than RM20,000")).toBeInTheDocument();
    expect(screen.getByTestId("juror-note")).toHaveTextContent("Looks like binary search.");
  });

  it("Release calls back with the line id, and only owners get the button", async () => {
    const onRelease = vi.fn();
    const { unmount } = render(<QuarantineCard line={l} jacks={JACKS} reasons={reasons} canRelease onRelease={onRelease} />);
    await userEvent.click(screen.getByRole("button", { name: "Release the line Ben to FinOps" }));
    expect(onRelease).toHaveBeenCalledWith("line-ben-finops");
    unmount();
    render(<QuarantineCard line={l} jacks={JACKS} reasons={reasons} canRelease={false} onRelease={onRelease} />);
    expect(screen.queryByRole("button", { name: /Release/ })).not.toBeInTheDocument();
  });
});

describe("AuditTable", () => {
  const t = (over: Partial<TicketRow> = {}): TicketRow => ({ seq: 4, at: Date.UTC(2026, 11, 2, 9, 0, 0), type: "DELIVERED", decision: "DELIVERED", chargedMillibits: 1000, bits: "1.00", hash: "abcdef0123456789".repeat(4), value: "NO", lineId: "line-ben-finops", agent: "code", ...over });
  const ev = { file: "q4-budget.csv", locator: "category=tools", sha256: "9f8e7d6c5b4a39281716151413121110".repeat(2) };

  it("shows #, decision, line, answer, bits, agent and a short hash", () => {
    render(<AuditTable tickets={[t()]} showEvidence={false} lineName={(id) => (id === "line-ben-finops" ? "Ben → FinOps" : undefined)} />);
    const row = screen.getByTestId("ticket-row");
    expect(within(row).getByText("4")).toBeInTheDocument();
    expect(within(row).getByTestId("decision-chip")).toHaveTextContent("Answered");
    expect(within(row).getByText(fullText("Ben → FinOps"))).toBeInTheDocument();
    expect(within(row).getByText("NO")).toBeInTheDocument();
    expect(within(row).getByText("code")).toBeInTheDocument();
    // the seal reads "abcd…6789 ← genesis" and carries the whole hash in its tooltip
    expect(within(row).getByText("abcd…6789")).toBeInTheDocument();
    expect(within(row).getByText("← genesis")).toBeInTheDocument();
    expect(within(row).getByText("abcd…6789").closest("td")).toHaveAttribute("title", "abcdef0123456789".repeat(4));
  });

  it("shows where each call came from in a Via column (slack, web, mcp), or a dash", () => {
    render(<AuditTable tickets={[t({ seq: 3, source: "mcp" }), t({ seq: 2, source: "web" }), t({ seq: 1, decision: "LINE_OPENED" })]} showEvidence={false} lineName={() => undefined} />);
    expect(screen.getByRole("columnheader", { name: "Via" })).toBeInTheDocument();
    expect(screen.getAllByTestId("via-cell").map((c) => c.textContent)).toEqual(["mcp", "web", "—"]);
  });

  it("owners get an Evidence column with file, locator and a short hash, never contents", () => {
    render(<AuditTable tickets={[t({ evidence: [ev] })]} showEvidence lineName={() => undefined} />);
    expect(screen.getByRole("columnheader", { name: "Evidence" })).toBeInTheDocument();
    expect(screen.getByTestId("evidence-cell")).toHaveTextContent("q4-budget.csv · category=tools · 9f8e7d6c");
  });

  it("non-owners get no Evidence column", () => {
    render(<AuditTable tickets={[t({ evidence: [ev] })]} showEvidence={false} lineName={() => undefined} />);
    expect(screen.queryByRole("columnheader", { name: "Evidence" })).not.toBeInTheDocument();
    expect(screen.queryByText(/q4-budget/)).not.toBeInTheDocument();
  });

  it("engine tickets such as LINE_OPENED keep their name", () => {
    render(<AuditTable tickets={[t({ decision: "LINE_OPENED", value: undefined })]} showEvidence={false} lineName={() => undefined} />);
    expect(screen.getByTestId("decision-chip")).toHaveTextContent("LINE_OPENED");
  });

  it("a CONNECT ticket reads Connected, not Not answering", () => {
    render(<AuditTable tickets={[t({ decision: "CONNECT", value: undefined })]} showEvidence={false} lineName={() => undefined} />);
    expect(screen.getByTestId("decision-chip")).toHaveTextContent("Connected");
  });

  it("says No tickets yet. when empty", () => {
    render(<AuditTable tickets={[]} showEvidence={false} lineName={() => undefined} />);
    expect(screen.getByText("No tickets yet.")).toBeInTheDocument();
  });

  it("badge: Chain verified or red Chain broken", () => {
    const { rerender } = render(<ChainBadge verified />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent("Chain verified");
    rerender(<ChainBadge verified={false} />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent("Chain broken");
    expect(screen.getByTestId("chain-badge")).toHaveAttribute("data-tone", "red");
  });
});

describe("Settings: vault status", () => {
  const ok: VaultStatusView = { jack: "@finops", state: "ok", label: "Vault policy valid", folder: "vaults/finops", counts: { modelFiles: 2, codeOnlyFiles: 1, secrets: 4, questions: 2 } };

  it("valid policy: counts in words", () => {
    expect(vaultLine(ok)).toEqual({ text: "Policy OK: 2 model files, 1 code-only file, 4 secrets, 2 questions", tone: "ok" });
  });
  it("no policy is amber, an error is red with the validation message", () => {
    expect(vaultLine({ ...ok, state: "none", counts: undefined })).toEqual({ text: "No vault policy: reading every file", tone: "warn" });
    expect(vaultLine({ ...ok, state: "error", error: "secret x: need hi - lo + 1 >= floor > 0", counts: undefined })).toEqual({ text: "secret x: need hi - lo + 1 >= floor > 0", tone: "bad" });
  });
  it("shows vault paths locally and hides them in sandbox", () => {
    const { rerender } = render(<VaultList vaults={[ok]} names={() => "FinOps"} showPaths />);
    expect(screen.getByText("vaults/finops")).toBeInTheDocument();
    rerender(<VaultList vaults={[{ ...ok, folder: undefined }]} names={() => "FinOps"} showPaths={false} />);
    expect(screen.queryByText(/vaults\//)).not.toBeInTheDocument();
    expect(screen.getByTestId("vault-status")).toHaveAttribute("data-tone", "ok");
  });
});

describe("Settings: sealed subjects, access link, model, Slack", () => {
  const sealed = { everyone: ["layoff", "salary"], byJack: { "@secops": ["breach"] } };
  it("shows the note and the terms, read-only when not editable", () => {
    render(<SealedSection sealed={sealed} editable={false} names={(j) => j.slice(1)} teams={["@secops"]} onSave={async () => {}} />);
    expect(screen.getByTestId("sealed-note")).toHaveTextContent(SEALED_NOTE);
    expect(screen.getByText("layoff")).toBeInTheDocument();
    expect(screen.getByText("breach")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("lets Admin add and remove a term and save", async () => {
    const onSave = vi.fn(async () => {});
    render(<SealedSection sealed={sealed} editable names={(j) => j.slice(1)} teams={["@secops"]} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove salary from Everyone" }));
    await userEvent.type(screen.getByLabelText("Add a sealed term for Everyone"), "bonus{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save sealed subjects" }));
    expect(onSave).toHaveBeenCalledWith({ everyone: ["layoff", "bonus"], byJack: { "@secops": ["breach"] } });
  });
  it("shows the server's message when sealing is refused", async () => {
    render(<SealedSection sealed={sealed} editable names={(j) => j} teams={[]} onSave={async () => { throw new Error("An existing line carries one of those terms."); }} />);
    await userEvent.type(screen.getByLabelText("Add a sealed term for Everyone"), "x{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save sealed subjects" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("An existing line carries");
  });
  it("access link: read-only shows the value, editable saves null for empty", async () => {
    const { rerender } = render(<AccessLinkSection value="https://access.example.com/x" source="env" editable={false} onSave={async () => {}} />);
    expect(screen.getByTestId("access-link")).toHaveTextContent("https://access.example.com/x");
    expect(screen.getByText(/set by the server's environment/)).toBeInTheDocument();
    const onSave = vi.fn(async () => {});
    rerender(<AccessLinkSection value="https://access.example.com/x" source="setting" editable onSave={onSave} />);
    await userEvent.clear(screen.getByLabelText("Access request link"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith(null);
  });
  it("model section: provider, names and quota in sandbox, and no token field of its own", () => {
    render(<ModelSection model={{ provider: "gemini", model: "gemma-4", fallbackModel: "gemini-3.5-flash-lite", status: "ok", quotaLeftToday: 397 }} quotaLeftToday={397} />);
    expect(screen.getByTestId("provider")).toHaveTextContent("Hosted model · gemma-4 · ready");
    expect(screen.getByTestId("quota-left")).toHaveTextContent("397");
    expect(screen.queryByLabelText("Admin token")).toBeNull();
  });
  it("admin controls: one token for Test model, which shows reply and latency", async () => {
    const onTest = vi.fn(async () => ({ reply: "OK", latencyMs: 412, model: "gemma-4" }));
    render(<AdminControls onTest={onTest} onReset={async () => {}} onAdvance={async () => {}} />);
    expect(screen.getAllByLabelText("Admin token")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Test model" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Admin token"), "tok");
    await userEvent.click(screen.getByRole("button", { name: "Test model" }));
    expect(onTest).toHaveBeenCalledWith("tok");
    expect(await screen.findByTestId("model-test-result")).toHaveTextContent("OK · 412 ms · gemma-4");
  });
  it("model status is one plain line: rules, or kind, model and state", () => {
    const line = (m: Parameters<typeof ModelSection>[0]["model"]) => {
      const { unmount } = render(<ModelSection model={m} />);
      const el = screen.getByTestId("provider");
      expect(el).toHaveAttribute("data-provider-id");
      expect(el).toHaveClass("text-xs", "text-muted");
      const t = el.textContent;
      unmount();
      return t;
    };
    expect(line({ provider: "rules", model: "rules", status: "rules" })).toBe("Answers come from rules");
    expect(line({ provider: "gemini", model: "gemma-4", status: "ok", quotaExhausted: true })).toBe("Answers come from rules");
    expect(line({ provider: "ollama", model: "gemma4:e4b", status: "ok" })).toBe("Local model · gemma4:e4b · ready");
    expect(line({ provider: "gemini", model: "gemma-4", status: "down" })).toBe("Hosted model · gemma-4 · offline");
    expect(screen.queryByText("Provider")).toBeNull();
  });
  it("the admin token is never written to browser storage", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    render(<AdminControls onTest={vi.fn()} onReset={async () => {}} onAdvance={async () => {}} />);
    const box = screen.getByLabelText("Admin token");
    expect(box).toHaveAttribute("type", "password");
    await userEvent.type(box, "super-secret-token");
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(set).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain("super-secret");
    set.mockRestore();
  });
  it("demo controls: Reset and Advance need the token, and send it", async () => {
    const onReset = vi.fn(async () => {});
    const onAdvance = vi.fn(async () => {});
    render(<AdminControls onTest={vi.fn()} onReset={onReset} onAdvance={onAdvance} />);
    expect(screen.getByRole("button", { name: "Reset" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Advance one week" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Admin token"), "t");
    await userEvent.click(screen.getByRole("button", { name: "Advance one week" }));
    expect(onAdvance).toHaveBeenCalledWith("t");
    expect(await screen.findByRole("status")).toHaveTextContent("Advance done.");
  });
  it("Slack mapping takes manual IDs, validates them, and saves the whole map", async () => {
    const onSave = vi.fn(async () => {});
    render(<SlackMapSection mapping={{ U0AAA: "@ana" }} people={JACKS.filter((j) => j.kind === "person")} onSave={onSave} />);
    await userEvent.type(screen.getByLabelText("Slack user ID"), "bad id!{Enter}");
    expect(screen.queryByText("BAD ID!")).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Slack user ID"));
    await userEvent.type(screen.getByLabelText("Slack user ID"), "u0bbb");
    await userEvent.selectOptions(screen.getByLabelText("Person"), "@ben");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.click(screen.getByRole("button", { name: "Save mapping" }));
    expect(onSave).toHaveBeenCalledWith({ U0AAA: "@ana", U0BBB: "@ben" });
  });
});

describe("Secrets, Quarantine and Audit as the Midnight Exchange", () => {
  it("a secret is a safe-deposit box: Box 01 · FinOps, a keyhole that glows once anyone narrowed it", () => {
    const { rerender } = render(<SecretCard secret={tools} jacks={JACKS} canReseal={false} onReseal={async () => {}} />);
    expect(screen.getByText("Box 01 · FinOps")).toBeInTheDocument();
    expect(screen.getByTestId("keyhole")).toHaveAttribute("data-lit", "true");
    expect(screen.queryByText("Floor")).not.toBeInTheDocument();
    expect(screen.queryByText("Known window")).not.toBeInTheDocument();
    expect(screen.getByTestId("revealed-text")).toHaveTextContent("Anyone could know: RM25,001–50,000 · floor RM20,000");
    expect(screen.getAllByTestId("narrowed-by")[0]).toHaveClass("min-h-6");
    rerender(<SecretCard secret={{ ...tools, narrowedBy: [] }} jacks={JACKS} canReseal={false} onReseal={async () => {}} />);
    expect(screen.getByTestId("keyhole")).toHaveAttribute("data-lit", "false");
  });

  it("a possessed line is a tombstone with the route, when it died, the narrowing questions and the release button", () => {
    const l = line({ id: "line-ben-finops", from: "@ben", status: "POSSESSED", topics: ["budget"], possession: { at: Date.UTC(2026, 11, 2, 10, 19), reasons: ["FLOOR"] } as never });
    const q = [
      { ...result({ id: "q1", lineId: "line-ben-finops", text: "At least RM 30,000 left in tools?", value: "YES", createdAt: Date.UTC(2026, 11, 2, 10, 12) }) },
      { ...result({ id: "q2", lineId: "line-ben-finops", text: "At least RM 40,000 left in tools?", decision: "POSSESSED", value: undefined, createdAt: Date.UTC(2026, 11, 2, 10, 19) }) },
    ];
    render(<QuarantineCard line={l} jacks={JACKS} reasons={[{ code: "FLOOR", text: "any answer would pin the tools budget tighter than RM20,000" }]} questions={q} canRelease onRelease={() => {}} now={Date.UTC(2026, 11, 2, 12, 0)} />);
    expect(screen.getByText("Here lies the line")).toBeInTheDocument();
    expect(screen.getByText(/^Possessed today at \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getAllByTestId("narrowing-question")).toHaveLength(2);
    expect(screen.getByText("Answered YES.")).toBeInTheDocument();
    expect(screen.getByText("Refused before code looked. The line hung up.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Release the line Ben to FinOps" })).toBeInTheDocument();
    expect(screen.getByTestId("quarantine-card").querySelector("[data-reason='FLOOR']")).toHaveTextContent("FLOOR");
  });

  it("the chain seal shows the count and offers to check again", async () => {
    const onRecheck = vi.fn();
    render(<ChainBadge verified total={9} onRecheck={onRecheck} />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent(/^Chain verified$/);
    expect(screen.getByText("9 of 9 seals match")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check the chain again" }));
    expect(onRecheck).toHaveBeenCalled();
  });

  it("a broken chain turns the seal red", () => {
    render(<ChainBadge verified={false} />);
    expect(screen.getByTestId("chain-badge")).toHaveTextContent("Chain broken");
    expect(screen.getByText("A seal does not match")).toBeInTheDocument();
  });

  it("the ledger is a real table with a stamp per row and each seal pointing at the one before", () => {
    const rows = [{ seq: 1, at: 1, type: "DELIVERED", decision: "DELIVERED", chargedMillibits: 0, bits: "1.00", hash: "a".repeat(64) }, { seq: 2, at: 2, type: "SEALED", decision: "SEALED", chargedMillibits: 0, bits: "0.00", hash: "b".repeat(64) }] as TicketRow[];
    render(<AuditTable tickets={[...rows].reverse()} all={rows} showEvidence={false} lineName={() => undefined} />);
    expect(screen.getByRole("table", { name: "Tickets" })).toBeInTheDocument();
    expect(screen.getAllByTestId("decision-chip").map((c) => c.textContent)).toEqual(["Sealed", "Answered"]);
    expect(screen.getByText("← aaaa…aaaa")).toBeInTheDocument();
    expect(screen.getByText("← genesis")).toBeInTheDocument();
  });
});

describe("Settings: the dial", () => {
  it("points at the provider in use, and at rules when no model answers", () => {
    expect(dialPosition(undefined).key).toBe("rules");
    expect(dialPosition({ provider: "ollama", model: "gemma", status: "ok" }).angle).toBe(-60);
    expect(dialPosition({ provider: "gemini", model: "gemma", status: "ok" }).angle).toBe(0);
    expect(dialPosition({ provider: "gemini", model: "gemma", status: "ok", quotaExhausted: true }).key).toBe("rules");
    expect(dialPosition({ provider: "rules", model: "rules", status: "rules" }).angle).toBe(60);
  });
  it("names the three positions and marks the active one", () => {
    render(<ModelDial model={{ provider: "gemini", model: "gemma", status: "ok" }} />);
    const items = within(screen.getByRole("list", { name: "Model providers" })).getAllByRole("listitem");
    expect(items.map((i) => i.querySelector("span")?.textContent)).toEqual(["Local model", "Hosted model", "No model"]);
    expect(items.map((i) => i.getAttribute("data-active"))).toEqual(["false", "true", "false"]);
    expect(screen.getByRole("img", { name: "Dial pointing at Hosted model" })).toBeInTheDocument();
  });
  it("prints the provider id in small muted text, for the active position only", () => {
    render(<ModelDial model={{ provider: "gemini", model: "gemma", status: "ok" }} />);
    const ids = document.querySelectorAll("[data-provider-id]");
    expect(ids).toHaveLength(1);
    expect(ids[0]).toHaveClass("text-xs", "text-muted");
    expect(ids[0]).toHaveTextContent("gemini");
  });
  it("has no copy about hosting, sample files or real data", () => {
    render(<ModelDial model={{ provider: "ollama", model: "gemma", status: "ok" }} />);
    expect(screen.queryByText(/sandbox|sample files|real data|nothing leaves/i)).not.toBeInTheDocument();
  });
});
