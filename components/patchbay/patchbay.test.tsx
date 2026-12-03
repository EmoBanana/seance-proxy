// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LinesPage from "@/app/(exchange)/lines/page";
import type { Jack, LineView } from "@/lib/types";
import { backend, renderApp, type Backend } from "../test-backend";
import { JACKS, line, result } from "../test-fixtures";

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search), usePathname: () => "/lines", useRouter: () => ({ push() {}, replace() {} }) }));

const L = (id: string, from: string, to: string, status: LineView["status"] = "OPEN", over: Partial<LineView> = {}): LineView => line({ id, from: `@${from}`, to: `@${to}`, status, ...over });
const REQ = L("line-ana-finops", "ana", "finops", "REQUESTED", { reason: "Client X asked whether we can fund a tools upgrade.", budgetMillibits: 4000, budgetBits: "4.00", bitsLeft: "4.00" });
const OPEN = L("line-ana-devops", "ana", "devops", "OPEN", { allowedAnswers: ["QUOTE_RM3K", "QUOTE_RM6K", "QUOTE_RM12K", "QUOTE_RM25K", "CUSTOM_QUOTE"], bitsLeft: "21.67", bitsLeftMillibits: 21670, budgetBits: "24.00", budgetMillibits: 24000, approvedAt: 50 });
const POSSESSED = L("line-ben-finops", "ben", "finops", "POSSESSED", { approvedAt: 40 });

/** Renders the Switchboard viewing as `who`, with the viewer stored the way the switch stores it. */
async function open(b: Backend, who = b.state.viewer) {
  window.localStorage.setItem("seance.viewer", who);
  b.state.viewer = who;
  const r = renderApp(<LinesPage />, b);
  await screen.findByRole("group", { name: "Board view" });
  await userEvent.click(screen.getByRole("button", { name: "Grid" }));
  await screen.findByTestId("bay-grid");
  return r;
}
const cell = (key: string) => document.querySelector<HTMLButtonElement>(`[data-cell="${key}"]`)!;
const selected = () => Array.from(document.querySelectorAll<HTMLElement>("[data-cell][aria-pressed=true]")).map((c) => c.dataset.cell);
const panel = () => within(screen.getByTestId("side-panel"));

beforeEach(() => {
  search = "";
  window.localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("Switchboard header", () => {
  it("has the eyebrow, the spooky title, one sentence and the two buttons", async () => {
    await open(backend());
    expect(screen.getByText("Switchboard · who rings whom", { selector: ".eyebrow" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Number, please?" })).toBeInTheDocument();
    expect(screen.getByText("Each cord is a whitelisted line: one caller, one agent, a few allowed replies.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plug in an agent" })).toHaveAttribute("href", "/agents/new");
    expect(screen.getByRole("button", { name: "Whitelist a caller" })).toBeInTheDocument();
  });

  it("Whitelist a caller opens the Patch a line sheet", async () => {
    await open(backend());
    await userEvent.click(screen.getByRole("button", { name: "Whitelist a caller" }));
    expect(await screen.findByRole("dialog", { name: "Patch a line" })).toBeInTheDocument();
  });

  it("has none of the old board: no cord board, no how-to-read, no banner, no directory, no tabs, no list toggle", async () => {
    await open(backend({ lines: [REQ, OPEN], requests: [REQ], owns: ["@finops"] }), "@finops");
    for (const t of [/How to read the board/, /Patch card/, /Nobody is waiting at the exchange/, /House list/, /Answers from/]) expect(screen.queryByText(t)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Board|List)$/ })).not.toBeInTheDocument();
    expect(document.querySelector("svg path[d^='M ']")).toBeNull();
  });
});

describe("the grid from state", () => {
  it("draws the cabinet plate, the legend, nameplates for answering jacks and for callers with lines", async () => {
    await open(backend({ lines: [REQ, OPEN, POSSESSED] }));
    expect(screen.getByRole("heading", { name: "The Midnight Exchange · Board No. 1" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Cord legend" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Live · 1", "Waiting · 1", "Possessed · 1", "Dead · 0"]);
    const cols = screen.getAllByTestId("bay-column");
    expect(cols.map((c) => c.textContent)).toEqual(["WennFamiliar", "FinOpsVault", "SecOpsVault", "DevOpsVault"]);
    expect(screen.getAllByTestId("bay-row").map((r) => r.textContent)).toEqual(["Ana2 lines · 1 live", "Ben1 line"]);
    expect(screen.getByRole("link", { name: "+ Plug in" })).toHaveAttribute("href", "/agents/new");
    expect(screen.getAllByRole("button", { name: "+ Whitelist a caller" }).length).toBeGreaterThan(0);
  });

  it("a cell with a line is a bay-cell with route text and a full label, no status chip and no line-row; an empty one is an empty-jack", async () => {
    await open(backend({ lines: [REQ, OPEN] }));
    const rows = screen.getAllByTestId("bay-cell");
    expect(rows).toHaveLength(2);
    const devops = rows.find((r) => r.dataset.line === "line-ana-devops")!;
    expect(devops).toHaveAttribute("aria-label", "Ana to DevOps, open, 21.67 of 24 bits left. Show the line.");
    expect(devops).toHaveTextContent("Ana → DevOps");
    expect(rows.find((r) => r.dataset.line === "line-ana-finops")).toHaveAttribute("aria-label", expect.stringContaining("pending approval"));
    expect(within(screen.getByTestId("bay-grid")).queryByTestId("status-chip")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("bay-grid")).queryByTestId("line-row")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("empty-jack")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Patch Ana to SecOps" })).toBeInTheDocument();
  });

  it("the route on a cell is hidden from sight but there for readers", async () => {
    await open(backend({ lines: [OPEN] }));
    const row = screen.getByTestId("bay-cell");
    expect(within(row).getByText("Ana → DevOps")).toHaveClass("sr-only");
  });

  it("each core follows its line's status", async () => {
    await open(backend({ lines: [REQ, OPEN, POSSESSED, L("d", "ben", "secops", "DEAD"), L("c", "ben", "devops", "CLOSED")] }));
    const core = (key: string) => cell(key).querySelector<HTMLElement>("[data-core]");
    expect(core("@ana|@devops")).toHaveAttribute("data-core", "open");
    expect(core("@ana|@devops")!.style.width).toBe("16px");
    expect(core("@ana|@finops")).toHaveAttribute("data-core", "waiting");
    expect(core("@ana|@finops")).toHaveClass("sp-flicker");
    expect(core("@ben|@finops")).toHaveAttribute("data-core", "possessed");
    expect(core("@ben|@finops")).toHaveTextContent("×");
    expect(core("@ben|@secops")).toHaveAttribute("data-core", "dead");
    expect(core("@ben|@secops")!.style.width).toBe("10px");
    expect(core("@ben|@devops")).toBeNull();
    expect(core("@ben|@wenn")).toBeNull();
    expect(cell("@ben|@devops")).toHaveAttribute("data-testid", "bay-cell");
  });

  it("lamps flicker only when something waits or a call rings", async () => {
    await open(backend({ lines: [REQ, OPEN], pendingCalls: [result({ to: "@devops", status: "PENDING" })] }));
    const lamp = (id: string) => document.querySelector(`[data-testid="bay-column"][data-jack="${id}"] [data-lamp]`)!;
    expect(lamp("@devops")).toHaveClass("sp-flicker-fast");
    expect(lamp("@finops")).toHaveClass("sp-flicker");
    expect(lamp("@secops")).not.toHaveClass("sp-flicker", "sp-flicker-fast");
  });

  it("shows a group header row when jacks carry a panel, each spanning its columns", async () => {
    const paneled: Jack[] = JACKS.map((j) => (j.id === "@finops" ? { ...j, panel: "Finance" } : j.answeredBy !== "none" ? { ...j, panel: "Other desks" } : j));
    await open(backend({ jacks: paneled, lines: [OPEN] }));
    const groups = screen.getAllByTestId("bay-group");
    expect(groups.map((g) => g.textContent)).toEqual(["Other desks", "Finance"]);
    expect(groups.map((g) => (g as HTMLElement).style.gridColumn)).toEqual(["span 3", "span 1"]);
  });
});

describe("selection", () => {
  it("is the first request waiting for the viewer, and the headers get gilt borders", async () => {
    const b = backend({ lines: [REQ, OPEN, POSSESSED], requests: [REQ], owns: ["@finops"] });
    await open(b, "@finops");
    expect(selected()).toEqual(["@ana|@finops"]);
    expect(cell("@ana|@finops")).toHaveStyle({ boxShadow: "inset 0 0 0 2px #F4D58D" });
    expect(document.querySelector('[data-testid="bay-row"][data-jack="@ana"]')).toHaveClass("border-gilt");
    expect(document.querySelector('[data-testid="bay-column"][data-jack="@finops"]')).toHaveClass("border-gilt");
    expect(document.querySelector('[data-testid="bay-row"][data-jack="@ben"]')).not.toHaveClass("border-gilt");
  });

  it("else the most recently active line", async () => {
    await open(backend({ lines: [OPEN, POSSESSED] }));
    expect(selected()).toEqual(["@ana|@devops"]);
    expect(panel().getByRole("heading", { level: 2 })).toHaveTextContent("Ana → DevOps");
  });

  it("exactly one cell is selected, and clicking another moves the selection and the panel", async () => {
    await open(backend({ lines: [OPEN, POSSESSED] }));
    await userEvent.click(cell("@ben|@finops"));
    expect(selected()).toEqual(["@ben|@finops"]);
    expect(panel().getByRole("heading", { level: 2 })).toHaveTextContent("Ben → FinOps");
  });

  it("the attention pill says how many wait and who first, and selects that cell", async () => {
    await open(backend({ lines: [REQ, OPEN], requests: [REQ], owns: ["@finops"] }), "@finops");
    await userEvent.click(cell("@ana|@devops"));
    const pill = screen.getByRole("button", { name: /1 waiting for you/ });
    expect(pill).toHaveTextContent("Ana asks to ring FinOps");
    await userEvent.click(pill);
    expect(selected()).toEqual(["@ana|@finops"]);
  });

  it("no pill when nothing waits for the viewer", async () => {
    await open(backend({ lines: [REQ, OPEN], requests: [REQ], owns: ["@ana"] }));
    expect(screen.queryByText(/waiting for you/)).not.toBeInTheDocument();
  });
});

describe("keyboard", () => {
  it("one cell is in the tab order, and it is the selected one", async () => {
    await open(backend({ lines: [OPEN, POSSESSED] }));
    const stops = Array.from(document.querySelectorAll<HTMLElement>("[data-cell]")).filter((c) => c.tabIndex === 0);
    expect(stops.map((c) => c.dataset.cell)).toEqual(["@ana|@devops"]);
  });

  it("arrow keys move focus and the tab stop, Enter selects, Space selects", async () => {
    await open(backend({ lines: [OPEN, POSSESSED] }));
    cell("@ana|@devops").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(cell("@ana|@secops"));
    expect(cell("@ana|@secops").tabIndex).toBe(0);
    expect(cell("@ana|@devops").tabIndex).toBe(-1);
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(cell("@ben|@secops"));
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(cell("@ben|@finops"));
    expect(selected()).toEqual(["@ana|@devops"]);
    await userEvent.keyboard("{Enter}");
    expect(selected()).toEqual(["@ben|@finops"]);
    await userEvent.keyboard("{ArrowUp}{ArrowRight} ");
    expect(selected()).toEqual(["@ana|@secops"]);
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(cell("@ana|@wenn"));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(cell("@ana|@devops"));
  });

  it("stops at the edges and skips the viewer's own jack", async () => {
    await open(backend({ lines: [OPEN] }), "@wenn");
    expect(screen.getAllByTestId("bay-row").map((r) => (r as HTMLElement).dataset.jack)).toEqual(["@wenn", "@ana"]);
    cell("@wenn|@finops").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(cell("@wenn|@finops"));
    await userEvent.keyboard("{ArrowDown}{ArrowLeft}");
    expect(document.activeElement).toBe(cell("@ana|@wenn"));
    // Wenn meeting Wenn is a hole: nothing above, so focus stays
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(cell("@ana|@wenn"));
    expect(document.querySelector('[data-cell="@wenn|@wenn"]')).toBeNull();
  });
});

describe("filters and search at scale", () => {
  const many: Jack[] = [...JACKS, ...["Legal", "Tax", "Data"].map((n): Jack => ({ id: `@${n.toLowerCase()}`, name: n, kind: "team", answeredBy: "vault", tags: [`@${n.toLowerCase()}`, "@desk"] }))];
  const lines = [REQ, OPEN, POSSESSED, L("t", "ben", "tax")];

  it("no search and no chips with six jacks and six callers or fewer", async () => {
    await open(backend({ lines }));
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Show" })).not.toBeInTheDocument();
  });

  it("more than six jacks: a Ring for… search and the filter chips All, Live, Waiting, Possessed", async () => {
    await open(backend({ jacks: many, lines }));
    expect(screen.getByRole("searchbox", { name: "Ring for a jack or a caller" })).toHaveAttribute("placeholder", "Ring for…");
    const chips = within(screen.getByRole("group", { name: "Show" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["All", "Live", "Waiting", "Possessed"]);
    expect(chips.map((c) => c.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
  });

  it("the chips dim non-matching cells to 25%", async () => {
    await open(backend({ jacks: many, lines }));
    const dim = () => Array.from(document.querySelectorAll<HTMLElement>("[data-cell]")).filter((c) => c.style.opacity === "0.25").length;
    const all = document.querySelectorAll("[data-cell]").length;
    expect(dim()).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "Possessed" }));
    expect(dim()).toBe(all - 1);
    expect(cell("@ben|@finops").style.opacity).toBe("1");
    await userEvent.click(screen.getByRole("button", { name: "Live" }));
    expect(["@ana|@devops", "@ben|@tax"].map((k) => cell(k).style.opacity)).toEqual(["1", "1"]);
    expect(cell("@ana|@finops").style.opacity).toBe("0.25");
    expect(screen.getByRole("button", { name: "Live" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(dim()).toBe(0);
  });

  it("the search filters columns by name or tag, and rows by caller name", async () => {
    await open(backend({ jacks: many, lines }));
    const box = screen.getByRole("searchbox");
    await userEvent.type(box, "desk");
    expect(screen.getAllByTestId("bay-column").map((c) => (c as HTMLElement).dataset.jack)).toEqual(["@legal", "@tax", "@data"]);
    expect(screen.getAllByTestId("bay-row")).toHaveLength(2);
    await userEvent.clear(box);
    await userEvent.type(box, "ben");
    expect(screen.getAllByTestId("bay-row").map((r) => (r as HTMLElement).dataset.jack)).toEqual(["@ben"]);
    expect(screen.getAllByTestId("bay-column")).toHaveLength(7);
    await userEvent.clear(box);
    await userEvent.type(box, "nobody");
    expect(screen.queryAllByTestId("bay-column")).toHaveLength(0);
    expect(screen.getByText("Nobody answers to that name.")).toBeInTheDocument();
  });

  it("the grid scrolls inside the cabinet with sticky headers and a sticky first column", async () => {
    await open(backend({ jacks: many, lines }));
    expect(screen.getByTestId("bay-grid").parentElement).toHaveClass("max-h-[70vh]", "overflow-auto");
    expect(screen.getAllByTestId("bay-column")[0]).toHaveClass("sticky");
    expect(screen.getAllByTestId("bay-row")[0]).toHaveClass("sticky", "left-0");
  });
});

describe("side panel: a request", () => {
  const b = () => backend({ lines: [REQ, OPEN], requests: [REQ], owns: ["@finops"] });

  it("shows Waiting for you, the title, the request card with its summary, the reason, what Ana would hear and the two buttons", async () => {
    await open(b(), "@finops");
    const p = panel();
    expect(p.getByText("Waiting for you")).toBeInTheDocument();
    expect(p.getByRole("heading", { level: 2 })).toHaveTextContent("Ana asks to ring FinOps");
    const card = p.getByTestId("request-card");
    expect(card).toHaveTextContent("Ana → FinOps · budget · YES/NO · 4 bits a week");
    expect(card).toHaveTextContent("“Client X asked whether we can fund a tools upgrade.”");
    expect(card).toHaveTextContent("Ana would hear YES or NO, with 4 bits a week before the line hangs up.");
    expect(within(card).getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Decline" })).toBeInTheDocument();
    expect(screen.getAllByTestId("request-card")).toHaveLength(1);
  });

  it("keeps the tighten-only controls in a closed 'Adjust before approving'", async () => {
    await open(b(), "@finops");
    const d = screen.getByText("Adjust before approving").closest("details")!;
    expect(d.open).toBe(false);
    await userEvent.click(screen.getByText("Adjust before approving"));
    expect(d.open).toBe(true);
    expect(within(d).getByRole("checkbox", { name: "Allow YES" })).toBeChecked();
    expect(within(d).getByRole("slider", { name: "Bits per week" })).toBeInTheDocument();
    expect(within(d).getByRole("switch", { name: "Ask before answering" })).toBeInTheDocument();
  });

  it("Approve sends nothing changed, then the panel shows the open line and the request card is gone", async () => {
    const be = b();
    await open(be, "@finops");
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(be.bodies["POST /api/lines/line-ana-finops/approve"]).toEqual({}));
    await waitFor(() => expect(screen.queryByTestId("request-card")).not.toBeInTheDocument());
    expect(panel().getByText("The line")).toBeInTheDocument();
    expect(panel().getByRole("heading", { level: 2 })).toHaveTextContent("Ana → FinOps");
    expect(selected()).toEqual(["@ana|@finops"]);
    // the whitelist has the only line-row, and the Grid cell has no status chip of its own
    const row = await screen.findAllByTestId("line-row").then((rs) => rs.filter((r) => r.textContent?.includes("Ana → FinOps")));
    expect(row).toHaveLength(1);
    expect(within(row[0]!).getByTestId("status-chip")).toHaveTextContent("Open");
  });

  it("sends only what the owner tightened", async () => {
    const be = b();
    await open(be, "@finops");
    await userEvent.click(screen.getByText("Adjust before approving"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Allow NO" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Keep at least two allowed answers.");
    expect(be.log).toEqual([]);
  });

  it("Decline calls the API and the request card goes", async () => {
    const be = b();
    await open(be, "@finops");
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(be.log).toContain("POST /api/lines/line-ana-finops/decline"));
    await waitFor(() => expect(screen.queryByTestId("request-card")).not.toBeInTheDocument());
  });

  it("someone who cannot decide it sees the line as awaiting its owner, with no buttons", async () => {
    await open(backend({ lines: [REQ], requests: [REQ], owns: ["@ana"] }));
    expect(screen.queryByTestId("request-card")).not.toBeInTheDocument();
    expect(panel().getByTestId("patch-stamp")).toHaveTextContent("Awaiting owner");
    expect(panel().queryByRole("button", { name: /Approve|Close the line|Release/ })).not.toBeInTheDocument();
  });
});

describe("side panel: a familiar approval", () => {
  it("shows the question, the draft value, Send and Don't answer", async () => {
    const wenn = L("line-ana-wenn", "ana", "wenn", "OPEN", { askFirst: true, approvedAt: 5 });
    const be = backend({ lines: [wenn], owns: ["@wenn"], approvals: [{ callId: "c9", from: "@ana", to: "@wenn", value: "ON_TRACK" }] }, { calls: [result({ id: "c9", from: "@ana", to: "@wenn", lineId: "line-ana-wenn", text: "Is the Client X release on track?", status: "PENDING", decision: "PENDING_APPROVAL" })] });
    await open(be, "@wenn");
    const p = panel();
    expect(p.getByText("Waiting for you")).toBeInTheDocument();
    await waitFor(() => expect(p.getByRole("heading", { level: 2 })).toHaveTextContent("Ana asks your familiar: “Is the Client X release on track?”"));
    expect(p.getByTestId("approval-card")).toHaveTextContent("ON_TRACK");
    expect(selected()).toEqual(["@ana|@wenn"]);
    await userEvent.click(p.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(be.log).toContain("POST /api/calls/c9/approval"));
    expect(be.bodies["POST /api/calls/c9/approval"]).toEqual({ approve: true });
    await waitFor(() => expect(screen.queryByTestId("approval-card")).not.toBeInTheDocument());
    expect(panel().getByText("The line")).toBeInTheDocument();
  });

  it("Don't answer sends approve: false, and the pill counts the approval", async () => {
    const wenn = L("line-ana-wenn", "ana", "wenn", "OPEN", { askFirst: true });
    const be = backend({ lines: [wenn], owns: ["@wenn"], approvals: [{ callId: "c9", from: "@ana", to: "@wenn" }] });
    await open(be, "@wenn");
    expect(screen.getByRole("button", { name: /1 waiting for you/ })).toHaveTextContent("Ana asks your familiar");
    await userEvent.click(panel().getByRole("button", { name: "Don't answer" }));
    await waitFor(() => expect(be.bodies["POST /api/calls/c9/approval"]).toEqual({ approve: false }));
  });
});

describe("side panel: a line", () => {
  it("shows the status stamp, allowed replies as chips, the bits meter and line, and no ask-first line when it is off", async () => {
    await open(backend({ lines: [OPEN] }));
    const p = panel();
    expect(p.getByText("The line")).toBeInTheDocument();
    expect(p.getByRole("heading", { level: 2 })).toHaveTextContent("Ana → DevOps");
    expect(p.getByTestId("patch-stamp")).toHaveTextContent("Live");
    expect(within(p.getByRole("list", { name: "Allowed replies" })).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["QUOTE_RM3K", "QUOTE_RM6K", "QUOTE_RM12K", "QUOTE_RM25K", "CUSTOM_QUOTE"]);
    expect(p.getByRole("meter", { name: "Bits left on this line" })).toHaveAttribute("aria-valuenow", "21670");
    expect(p.getByTestId("bits-line")).toHaveTextContent("21.67 of 24 bits left · each reply spends 2.32");
    expect(p.queryByText(/Ask first/)).not.toBeInTheDocument();
    expect(p.getByText("No calls on this line yet.")).toBeInTheDocument();
  });

  it("says 'Ask first: Wenn approves every reply' only when it is on", async () => {
    await open(backend({ lines: [L("w", "ana", "wenn", "OPEN", { askFirst: true })] }));
    expect(panel().getByText("Ask first: Wenn approves every reply")).toBeInTheDocument();
  });

  it("puts the last call on a parchment slip", async () => {
    await open(backend({ lines: [OPEN] }, { calls: [result({ id: "k1", lineId: "line-ana-devops", from: "@ana", to: "@devops", text: "What should we quote?", value: "QUOTE_RM12K", createdAt: 1 }), result({ id: "k2", lineId: "line-ana-devops", text: "Older one", value: "NO", createdAt: 0 })] }));
    await waitFor(() => expect(panel().getByText("“What should we quote?” → QUOTE_RM12K")).toBeInTheDocument());
    expect(panel().getByText("Last call").closest(".slip")).not.toBeNull();
  });

  it("open: Listen on the line goes to /calls, and the owner gets Close the line", async () => {
    const be = backend({ lines: [OPEN], owns: ["@devops"] });
    await open(be);
    expect(panel().getByRole("link", { name: "Listen on the line" })).toHaveAttribute("href", "/calls");
    await userEvent.click(panel().getByRole("button", { name: "Close the line" }));
    await waitFor(() => expect(be.log).toContain("DELETE /api/lines/line-ana-devops"));
  });

  it("a viewer who does not own the jack gets no Close the line", async () => {
    await open(backend({ lines: [OPEN], owns: ["@ana"] }));
    expect(panel().queryByRole("button", { name: "Close the line" })).not.toBeInTheDocument();
    expect(panel().getByRole("link", { name: "Listen on the line" })).toBeInTheDocument();
  });

  it("possessed: Open the crypt goes to /quarantine, and the owner may Release", async () => {
    const be = backend({ lines: [POSSESSED], owns: ["@finops"] });
    await open(be, "@finops");
    expect(panel().getByTestId("patch-stamp")).toHaveTextContent("Possessed");
    expect(panel().getByRole("link", { name: "Open the crypt" })).toHaveAttribute("href", "/quarantine");
    expect(panel().queryByRole("link", { name: "Listen on the line" })).not.toBeInTheDocument();
    await userEvent.click(panel().getByRole("button", { name: "Release" }));
    await waitFor(() => expect(be.log).toContain("POST /api/lines/line-ben-finops/release"));
  });

  it("a closed line has the stamp Closed and nothing to do", async () => {
    await open(backend({ lines: [L("x", "ana", "finops", "CLOSED")], owns: ["@finops"] }));
    expect(panel().getByTestId("patch-stamp")).toHaveTextContent("Closed");
    expect(panel().queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("side panel: an empty jack", () => {
  it("names the patch and shows the form inline with From and To fixed", async () => {
    await open(backend({ lines: [OPEN] }));
    await userEvent.click(cell("@ana|@secops"));
    const p = panel();
    expect(p.getByText("An empty jack")).toBeInTheDocument();
    expect(p.getByRole("heading", { level: 2 })).toHaveTextContent("Patch Ana → SecOps");
    expect(p.getByRole("form", { name: "New line" })).toBeInTheDocument();
    expect(p.queryByLabelText("From")).not.toBeInTheDocument();
    expect(p.queryByLabelText("To")).not.toBeInTheDocument();
  });

  it("the owner opens the line at once: 'Open the line', no reason field", async () => {
    const be = backend({ lines: [OPEN], owns: ["@secops"] });
    await open(be);
    await userEvent.click(cell("@ana|@secops"));
    const p = panel();
    expect(p.queryByLabelText("Why do you need it?")).not.toBeInTheDocument();
    await userEvent.type(p.getByLabelText("Topics"), "compliance{Enter}");
    await userEvent.click(p.getByRole("button", { name: "Open the line" }));
    await waitFor(() => expect(be.log).toContain("POST /api/lines"));
    expect(be.bodies["POST /api/lines"]).toMatchObject({ from: "@ana", to: "@secops", topics: ["compliance"], allowedAnswers: ["YES", "NO"] });
    await waitFor(() => expect(cell("@ana|@secops")).toHaveAttribute("data-testid", "bay-cell"));
    expect(panel().getByText("The line")).toBeInTheDocument();
  });

  it("anyone else asks as themself on their own row: 'Request the line' with a reason", async () => {
    const be = backend({ lines: [OPEN] });
    await open(be, "@ben");
    expect(screen.getAllByTestId("bay-row").map((r) => (r as HTMLElement).dataset.jack)).toEqual(["@ben", "@ana"]);
    await userEvent.click(cell("@ben|@secops"));
    const p = panel();
    expect(p.getByRole("heading", { level: 2 })).toHaveTextContent("Patch Ben → SecOps");
    await userEvent.type(p.getByLabelText("Topics"), "compliance{Enter}");
    await userEvent.type(p.getByLabelText("Why do you need it?"), "For the audit.");
    await userEvent.click(p.getByRole("button", { name: "Request the line" }));
    await waitFor(() => expect(be.log).toContain("POST /api/lines/request"));
    expect(be.bodies["POST /api/lines/request"]).toMatchObject({ from: "@ben", to: "@secops", reason: "For the audit." });
  });

  it("on another caller's row a non-owner cannot ask for them", async () => {
    await open(backend({ lines: [OPEN] }), "@ben");
    await userEvent.click(cell("@ana|@secops"));
    expect(panel().getByText("Only Ana or SecOps's owner can patch this line.")).toBeInTheDocument();
    expect(panel().queryByRole("form")).not.toBeInTheDocument();
  });

  it("with no lines at all the viewer's own row still shows, so there is a jack to patch", async () => {
    await open(backend({ lines: [] }), "@ana");
    expect(screen.getAllByTestId("empty-jack")).toHaveLength(4);
    expect(panel().getByText("An empty jack")).toBeInTheDocument();
  });
});
