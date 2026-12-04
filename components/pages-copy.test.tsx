// @vitest-environment jsdom
// The page pattern (eyebrow = "spooky name · plain name", one sentence of at most 16 words (The Line's is 18, spec 18), one main panel, at most one side panel)
// and the copy sweep (nothing names the stack or the environment) over every page, rendered against a fake API.
import { screen, waitFor, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentsPage from "@/app/(exchange)/agents/new/page";
import AuditPage from "@/app/(exchange)/audit/page";
import CallsPage from "@/app/(exchange)/calls/page";
import LinesPage from "@/app/(exchange)/lines/page";
import QuarantinePage from "@/app/(exchange)/quarantine/page";
import SecretsPage from "@/app/(exchange)/secrets/page";
import SettingsPage from "@/app/(exchange)/settings/page";
import WelcomePage from "@/app/(site)/page";
import type { SecretView, TicketRow } from "@/lib/types";
import { backend, renderApp, type Backend } from "./test-backend";
import { line, result } from "./test-fixtures";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }) }));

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
  narrowedBy: [{ at: Date.UTC(2026, 11, 2, 8, 33), from: "@ben", lineId: "line-ben-finops", bits: "1.58", chargedMillibits: 1585 }],
};
const ticket = (seq: number, over: Partial<TicketRow> = {}): TicketRow => ({ seq, at: Date.UTC(2026, 11, 2, 9, seq), type: "DELIVERED", decision: "DELIVERED", chargedMillibits: 1000, bits: "1.00", hash: "ab".repeat(32), value: "NO", lineId: "line-ben-finops", agent: "code", ...over });

/** A busy exchange: a request, a possessed line, calls, a secret, a chain, a hosted model and a vault. */
function exchange(mode: "sandbox" | "local" = "sandbox", viewer = "@finops"): Backend {
  const possessed = line({ id: "line-ben-finops", from: "@ben", status: "POSSESSED", possession: { at: Date.UTC(2026, 11, 2, 10, 19), reasons: ["FLOOR"] } as never });
  const req = line({ id: "line-ana-finops", status: "REQUESTED", reason: "Client X asked." });
  const b = backend(
    { mode, viewer, owns: ["@finops"], lines: [req, possessed], requests: [req] },
    {
      calls: [result({ id: "c1", lineId: "line-ben-finops", from: "@ben", to: "@finops", agent: "gemma-4-26b-a4b-it" })],
      secrets: [tools],
      audit: { verified: true, total: 2, tickets: [ticket(1), ticket(2)] },
      model: { provider: "gemini", model: "gemma-4-26b-a4b-it", fallbackModel: "gemini-3.5-flash-lite", status: "ok", quotaLeftToday: 397 },
    },
  );
  b.settings = { ...b.settings, mode, vaults: [{ jack: "@finops", state: "ok", label: "Vault policy valid", folder: "vaults/finops", counts: { modelFiles: 2, codeOnlyFiles: 1, secrets: 4, questions: 2 } }], slackUsers: { U0AAA: "@ana" } };
  return b;
}

const PAGES: { eyebrow: string; title: string; Page: ComponentType; ready: RegExp | string; maxWords?: number }[] = [
  { eyebrow: "Switchboard · who rings whom", title: "Number, please?", Page: LinesPage, ready: "Board No. 1" },
  // Spec 18 names MCP in The Line's intro: "Every call, from Slack, the web or an MCP agent, ..." is 18 words.
  { eyebrow: "The Line · live calls", title: "Who's on the line?", Page: CallsPage, ready: "Slips off the wire", maxWords: 18 },
  { eyebrow: "The Vault · secrets", title: "What the dead keep", Page: SecretsPage, ready: "Tools budget left (Q4)" },
  { eyebrow: "The Crypt · quarantine", title: "Lines that asked too much", Page: QuarantinePage, ready: "Here lies the line" },
  { eyebrow: "The Ledger · audit log", title: "Every word, written down", Page: AuditPage, ready: "Chain verified" },
  { eyebrow: "The Desk · settings", title: "Behind the board", Page: SettingsPage, ready: "Demo controls" },
  { eyebrow: "Plug in an agent", title: "Wire a new jack", Page: AgentsPage, ready: "What answers this jack?" },
];

const BANNED = /gemini|gemma|ollama|sandbox|sample files|as it would arrive from slack|built with kiro|hosted demo/i;

/** All the text a reader or a screen reader gets: the visible text plus labels and titles, minus the muted provider ids on Settings. */
function readable(): string {
  const root = document.body.cloneNode(true) as HTMLElement;
  root.querySelectorAll("[data-provider-id]").forEach((n) => n.remove());
  const attrs = Array.from(root.querySelectorAll("[aria-label], [title], [placeholder], img[alt]")).flatMap((n) => ["aria-label", "title", "placeholder", "alt"].map((a) => n.getAttribute(a) ?? ""));
  return [root.textContent ?? "", ...attrs].join("\n");
}

const words = (t: string): number => t.trim().split(/\s+/).filter(Boolean).length;

beforeEach(() => window.localStorage.clear());

describe("the page pattern", () => {
  it.each(PAGES)("$eyebrow: spooky and plain eyebrow, spooky h1, at most one line of 16 words", async ({ eyebrow, title, Page, ready, maxWords = 16 }) => {
    const b = exchange();
    window.localStorage.setItem("seance.viewer", "@finops");
    renderApp(<Page />, b);
    await screen.findByText(ready, { exact: typeof ready === "string" });
    const head = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(head.querySelector(".eyebrow")).toHaveTextContent(new RegExp(`^${eyebrow}$`));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    const sentences = head.querySelectorAll("p");
    expect(sentences.length).toBeLessThanOrEqual(1);
    for (const p of sentences) {
      expect(words(p.textContent ?? "")).toBeLessThanOrEqual(maxWords);
    }
    // "<spooky name> · <plain name>" everywhere except the builder
    expect(head.querySelector(".eyebrow")!.textContent!.includes(" · ")).toBe(eyebrow !== "Plug in an agent");
    expect(readable()).not.toMatch(/How to read the board|How a line gets possessed|Owner receipts/);
  });

  it("every page has exactly one h1 and no explainer plates between the header and the panel", async () => {
    for (const { Page, ready } of PAGES) {
      const b = exchange();
      window.localStorage.setItem("seance.viewer", "@finops");
      const { unmount } = renderApp(<Page />, b);
      await screen.findByText(ready, { exact: typeof ready === "string" });
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      unmount();
    }
  });
});

describe("no copy names the stack or the environment", () => {
  it.each([...PAGES.map((p) => [p.eyebrow, p.Page, p.ready] as const), ["Welcome", WelcomePage, "Number, please?"] as const])("%s", async (_name, Page, ready) => {
    const b = exchange();
    window.localStorage.setItem("seance.viewer", "@finops");
    renderApp(<Page />, b);
    await screen.findAllByText(ready, { exact: typeof ready === "string" });
    // give the polls a moment to fill the page
    await waitFor(() => expect(document.body.textContent?.length).toBeGreaterThan(200));
    expect(readable()).not.toMatch(BANNED);
  });

  it("Settings in local mode, with the Advanced section open, is clean too", async () => {
    const b = exchange("local", "admin");
    window.localStorage.setItem("seance.viewer", "admin");
    renderApp(<SettingsPage />, b);
    await screen.findByText("Demo controls");
    document.querySelectorAll("details").forEach((d) => (d.open = true));
    expect(readable()).not.toMatch(BANNED);
    expect(screen.getByRole("heading", { name: "Slack mapping" })).toBeInTheDocument();
  });

  it("the muted provider id and model names are the only place the stack shows, and only on Settings", async () => {
    const b = exchange();
    window.localStorage.setItem("seance.viewer", "@finops");
    renderApp(<SettingsPage />, b);
    await screen.findByText("Demo controls");
    await waitFor(() => expect(screen.getByTestId("provider")).toHaveTextContent("Hosted model"));
    expect(screen.getByTestId("provider")).toHaveTextContent("Hosted model · gemma-4-26b-a4b-it · ready");
    expect(screen.getByTestId("provider")).toHaveAttribute("data-provider-id");
    expect(screen.getByTestId("provider")).toHaveClass("text-xs", "text-muted");
  });
});

describe("Settings", () => {
  it("has four sections, an Advanced details that starts closed, and the one-line keys notice", async () => {
    const b = exchange("local", "admin");
    window.localStorage.setItem("seance.viewer", "admin");
    renderApp(<SettingsPage />, b);
    await screen.findByText("Demo controls");
    const sections = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(sections).toEqual(["The model", "Sealed subjects", "When the answer is no", "Demo controls"]);
    const advanced = screen.getByText("Advanced").closest("details")!;
    expect(advanced.open).toBe(false);
    expect(within(advanced).getByRole("heading", { name: "Demo controls" })).toBeInTheDocument();
    expect(advanced).toHaveTextContent("Vaults");
    expect(advanced).toHaveTextContent("Slack mapping");
    expect(screen.getAllByLabelText("Admin token")).toHaveLength(1);
    expect(within(advanced).getByLabelText("Admin token")).toBeInTheDocument();
    expect(within(advanced).getByRole("button", { name: "Test model" })).toBeInTheDocument();
    expect(screen.getByText("Keys are never shown or entered here.")).toBeInTheDocument();
    expect(screen.queryByText(/House rules/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Always on/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("mode-badge")).not.toBeInTheDocument();
  });

  it("the Slack mapping is not offered outside local mode, and the vaults still are", async () => {
    const b = exchange();
    window.localStorage.setItem("seance.viewer", "@finops");
    renderApp(<SettingsPage />, b);
    await screen.findByText("Demo controls");
    const advanced = screen.getByText("Advanced").closest("details")!;
    expect(advanced).toHaveTextContent("Vaults");
    expect(advanced).not.toHaveTextContent("Slack mapping");
    expect(screen.getByTestId("vault-row")).toBeInTheDocument();
  });

  it("the provider dial is named Local model, Hosted model and No model", async () => {
    renderApp(<SettingsPage />, exchange());
    await screen.findByText("Demo controls");
    await waitFor(() => expect(screen.getAllByRole("listitem").some((i) => i.textContent?.startsWith("Hosted model"))).toBe(true));
    expect(screen.getByText("Local model")).toBeInTheDocument();
    expect(screen.getByText("No model")).toBeInTheDocument();
  });
});

describe("Live calls, Secrets, Quarantine and Audit log", () => {
  it("Live calls has the composer, the feed beside the Line meters, no intro paragraph and no owner receipts", async () => {
    const b = exchange();
    window.localStorage.setItem("seance.viewer", "@finops");
    renderApp(<CallsPage />, b);
    await screen.findByText("Slips off the wire");
    expect(screen.getByRole("button", { name: /Try it without Slack/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Every call, from Slack, the web or an MCP agent, comes back as a slip with one stamp.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Line meters" })).toBeInTheDocument();
    expect(screen.queryByText(/Owner receipts|Each reply spends bits/)).not.toBeInTheDocument();
    for (const m of screen.getAllByRole("meter")) expect(m).toHaveAttribute("aria-valuemax");
    expect((await screen.findAllByTestId("call-card"))).toHaveLength(1);
    expect(screen.queryByText(/answered by/)).not.toBeInTheDocument();
    const slip = screen.getByTestId("call-card").closest("li")!;
    expect(slip.className).toMatch(/rotate-\[0\.5deg\]/);
  });

  it("Live calls is the live log: source tags on slips, the drawer first, Ask as from the data", async () => {
    const b = exchange();
    b.calls = [result({ id: "w", source: "web" }), result({ id: "sl", source: "slack", createdAt: 2 }), result({ id: "m", source: "mcp", createdAt: 3 })];
    window.localStorage.setItem("seance.viewer", "@ana");
    renderApp(<CallsPage />, b);
    await screen.findByText("Slips off the wire");
    expect((await screen.findAllByTestId("source-tag")).map((t) => t.textContent).sort()).toEqual(["via MCP", "via Slack", "via the web"]);
    const drawer = screen.getByRole("button", { name: /Try it without Slack/ });
    expect(drawer.compareDocumentPosition(screen.getByText("Slips off the wire")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByLabelText("Ask as")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Wenn", "Ana", "Ben"]);
    expect(screen.getByLabelText("Ask as")).toHaveValue("@ana");
  });

  it("an empty feed says the switchboard is quiet and where to ask", async () => {
    const b = exchange();
    b.calls = [];
    renderApp(<CallsPage />, b);
    expect(await screen.findByText("The switchboard is quiet.")).toBeInTheDocument();
    const hint = screen.getByText(/^Tag an agent in Slack, or/);
    expect(hint).toHaveTextContent("Tag an agent in Slack, or try it without Slack");
    expect(hint.textContent).not.toMatch(/\b(below|above|left|right)\b/i);
    expect(within(hint).getByRole("button", { name: "try it without Slack" }).className).toMatch(/min-h-8.*text-gilt.*underline/);
  });

  it("the hint button opens a closed drawer, keeps the choice and focuses the Question box", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    window.sessionStorage.clear();
    const b = exchange("local", "admin");
    b.state.status.slack.online = true;
    b.calls = [];
    window.localStorage.setItem("seance.viewer", "admin");
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    renderApp(<CallsPage />, b);
    await screen.findByText("The switchboard is quiet.");
    const drawer = screen.getByRole("button", { name: /Try it without Slack/ });
    expect(drawer).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "try it without Slack" }));
    expect(drawer).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Question")).toHaveFocus();
    expect(scroll).toHaveBeenCalled();
    expect(window.sessionStorage.getItem("seance.try-open")).toBe("1");
    window.sessionStorage.clear();
  });

  it("the drawer is closed when Slack is online outside the sandbox", async () => {
    const b = exchange("local", "admin");
    b.state.status.slack.online = true;
    window.localStorage.setItem("seance.viewer", "admin");
    renderApp(<CallsPage />, b);
    await screen.findByText("Slips off the wire");
    expect(screen.getByRole("button", { name: /Try it without Slack/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("Secrets shows only the boxes: no files panel, no vault tabs for a single vault, three per row from 1280px, two below", async () => {
    renderApp(<SecretsPage />, exchange());
    await screen.findByText("Tools budget left (Q4)");
    expect(screen.queryByText(/Files in this vault|Change what this vault may open|Reseal when/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("vault-files")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Choose a vault" })).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Safe-deposit boxes" }).className).toContain("@min-[1280px]:grid-cols-3");
    expect(screen.getByTestId("narrowed-by")).toHaveTextContent(/^Ben · 1\.58 bits · \d\d:\d\d$/);
  });

  it("Secrets shows vault tabs only when the viewer owns several vaults", async () => {
    const b = exchange();
    b.secrets = [tools, { ...tools, key: "secops.x", label: "Open findings", owner: "@secops" }];
    renderApp(<SecretsPage />, b);
    await screen.findByText("Tools budget left (Q4)");
    expect(screen.getByRole("group", { name: "Choose a vault" })).toBeInTheDocument();
  });

  it("an empty Vault says so and offers View as the first team that owns secrets", async () => {
    const b = exchange("sandbox", "@ana");
    b.secrets = [];
    window.localStorage.setItem("seance.viewer", "@ana");
    renderApp(<SecretsPage />, b);
    await screen.findByText("You don't own any secrets.");
    expect(screen.queryByText(/Switch Viewing as/)).not.toBeInTheDocument();
    const { default: userEvent } = await import("@testing-library/user-event");
    await userEvent.click(await screen.findByRole("button", { name: "View as FinOps" }));
    await waitFor(() => expect(window.localStorage.getItem("seance.viewer")).toBe("@finops"));
  });

  it("Quarantine is the tombstones and nothing else", async () => {
    renderApp(<QuarantinePage />, exchange());
    await screen.findByText("Here lies the line");
    expect(screen.getAllByTestId("quarantine-card")).toHaveLength(1);
    expect(screen.queryByText(/How a line gets possessed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("Quarantine keeps its empty state", async () => {
    const b = exchange();
    b.state.lines = [];
    renderApp(<QuarantinePage />, b);
    expect(await screen.findByText("The crypt is empty. Every line is behaving.")).toBeInTheDocument();
  });

  it("Audit log: a 72px seal in the header row, then filters and Export as CSV on one line, then the ledger table", async () => {
    renderApp(<AuditPage />, exchange());
    await screen.findByText("Chain verified");
    const head = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(head).toContainElement(screen.getByTestId("chain-badge"));
    expect(screen.getByTestId("chain-badge").closest("div[class*='h-[72px]']")).not.toBeNull();
    const filters = screen.getByRole("group", { name: "Show entries" });
    expect(filters.parentElement).toContainElement(screen.getByRole("button", { name: "Export as CSV" }));
    expect(screen.getByRole("table", { name: "Tickets" })).toBeInTheDocument();
    expect(screen.queryByText(/Owners see the question text/)).not.toBeInTheDocument();
  });
});

describe("Plug in an agent: the stepper", () => {
  const stepTitles = ["What answers this jack?", "Engrave the nameplate", "What may it open?", "Secrets and their floors", "Questions it can answer", "Seal the subjects it never discusses", "Whitelist the callers"];
  it("shows one step at a time, with Back and Next and a rail of seven", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    renderApp(<AgentsPage />, exchange());
    await screen.findByText(stepTitles[0]!);
    const rail = screen.getByRole("navigation", { name: "Steps" });
    expect(rail.querySelectorAll("button")).toHaveLength(7);
    expect(rail.querySelector("[aria-current=step]")).toHaveTextContent("Type");
    expect(screen.getByRole("button", { name: /Back/ })).toBeDisabled();
    const visible = () => stepTitles.filter((t) => screen.queryByText(t));
    expect(visible()).toEqual([stepTitles[0]]);
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(visible()).toEqual([stepTitles[1]]);
    expect(rail.querySelector("[aria-current=step]")).toHaveTextContent("Nameplate");
    expect(rail.querySelector("button")).toHaveTextContent("(done)");
    await userEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(visible()).toEqual([stepTitles[0]]);
    for (let i = 0; i < 6; i++) await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(visible()).toEqual([stepTitles[6]]);
    expect(screen.queryByRole("button", { name: /Next/ })).not.toBeInTheDocument();
    await userEvent.click(within_rail(rail, "Files"));
    expect(visible()).toEqual([stepTitles[2]]);
  });

  it("keeps the preview column on the right with the same outputs while the steps change", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    renderApp(<AgentsPage />, exchange());
    await screen.findByText(stepTitles[0]!);
    await userEvent.click(screen.getByRole("button", { name: "FinOps" }));
    const preview = screen.getByRole("complementary", { name: "Preview" });
    expect(preview).toHaveTextContent("Download vault-policy.json");
    expect(preview).toHaveTextContent("Copy the people.json entry");
    expect(screen.getByTestId("preview-name")).toHaveTextContent("FinOps");
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByRole("complementary", { name: "Preview" })).toBe(preview);
    expect(screen.getByTestId("preview-name")).toHaveTextContent("FinOps");
    expect(screen.getByTestId("save-hint")).toHaveTextContent("vaults/finops/vault-policy.json");
  });
});

function within_rail(rail: HTMLElement, name: string): HTMLElement {
  const b = Array.from(rail.querySelectorAll("button")).find((x) => x.textContent?.startsWith(name) || x.textContent?.includes(name));
  if (!b) throw new Error(`no ${name} in the rail`);
  return b;
}

describe("Welcome", () => {
  it("keeps its content, drops the sandbox note and ends with 'MIT licence · Source on GitHub'", async () => {
    renderApp(<WelcomePage />, exchange());
    expect(screen.getByRole("heading", { level: 1, name: "Number, please?" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Enter the exchange" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Try to make it spill" })).toBeInTheDocument();
    expect(screen.queryByText(/hosted demo|sample files/i)).not.toBeInTheDocument();
    const footer = screen.getByRole("contentinfo");
    expect(footer.textContent).toMatch(/MIT licence · Source on GitHub/);
    expect(footer.textContent).not.toMatch(/Kiro/);
    expect(screen.getByRole("link", { name: "Source on GitHub" })).toBeInTheDocument();
  });
});
