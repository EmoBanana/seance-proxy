// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LinesPage from "@/app/(exchange)/lines/page";
import type { LineView } from "@/lib/types";
import { showGhost, showLabels } from "./board";
import { backend, renderApp, type Backend } from "../test-backend";
import { line } from "../test-fixtures";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/lines", useRouter: () => ({ push() {}, replace() {} }) }));

const L = (id: string, from: string, to: string, status: LineView["status"] = "OPEN", over: Partial<LineView> = {}): LineView => line({ id, from: `@${from}`, to: `@${to}`, status, ...over });
const REQ = L("line-ana-finops", "ana", "finops", "REQUESTED", { reason: "Client X asked.", budgetMillibits: 4000, budgetBits: "4.00", bitsLeft: "4.00", bitsLeftMillibits: 4000 });
const DEVOPS = L("line-ana-devops", "ana", "devops", "OPEN", { approvedAt: 50 });
const SECOPS = L("line-ana-secops", "ana", "secops", "OPEN", { approvedAt: 30 });
const BEN = L("line-ben-finops", "ben", "finops", "POSSESSED", { approvedAt: 40 });

async function open(b: Backend, who: string, owns?: string[]) {
  if (owns) b.state.owns = owns;
  window.localStorage.setItem("seance.viewer", who);
  b.state.viewer = who;
  renderApp(<LinesPage />, b);
  await screen.findByRole("group", { name: "Board view" });
  await screen.findByTestId("board-face");
}
const exchange = (): Backend => backend({ lines: [REQ, DEVOPS, SECOPS, BEN], requests: [REQ], owns: ["@finops"] });
const tags = () => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="line-tag"]')).map((t) => t.dataset.line);
const cord = (id: string) => document.querySelector<SVGGElement>(`[data-testid="cord"][data-line="${id}"]`)!;
const plate = (name: RegExp) => screen.getByRole("button", { name });

beforeEach(() => window.localStorage.clear());

describe("the Switchboard cabinet", () => {
  it("has the plate, the legend with counts and a Cords | Grid toggle, Cords by default", async () => {
    await open(exchange(), "@finops");
    expect(screen.getByRole("heading", { name: "Board No. 1" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Cord legend" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Live · 2", "Waiting · 1", "Possessed · 1", "Dead · 0"]);
    const group = screen.getByRole("group", { name: "Board view" });
    expect(within(group).getByRole("button", { name: "Cords" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("bay-grid")).not.toBeInTheDocument();
    expect(screen.getByText("No operator on duty.", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Agents · they answer")).toBeInTheDocument();
  });

  it("lays agents out as plates with Vault or Familiar and the short spare plates", async () => {
    await open(exchange(), "@finops");
    expect(screen.getByRole("link", { name: "Plug in" })).toHaveAttribute("href", "/agents/new");
    expect(screen.getByRole("button", { name: "Whitelist" })).toBeInTheDocument();
    expect(plate(/^Wenn, Familiar/)).toBeInTheDocument();
    expect(plate(/^FinOps, Vault/)).toBeInTheDocument();
    expect(screen.getAllByTestId("caller").map((c) => c.dataset.caller)).toEqual(["@ben", "@ana"]); // barycentre: Ben rings only FinOps, Ana also SecOps and DevOps
  });

  it("focuses FinOps for its owner (Ana's request waits), shows tags on its cords only, and dims the others", async () => {
    await open(exchange(), "@finops");
    expect(plate(/^FinOps/)).toHaveAttribute("aria-pressed", "true");
    expect(plate(/^DevOps/)).toHaveAttribute("aria-pressed", "false");
    expect(tags().sort()).toEqual(["line-ana-finops", "line-ben-finops"]);
    expect(cord("line-ana-finops")).toHaveAttribute("data-opacity", "1");
    expect(cord("line-ana-devops")).toHaveAttribute("data-opacity", "0.35");
    expect(screen.queryByText(/Showing only/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Who may ring FinOps" })).toBeInTheDocument();
  });

  it("focuses the agent of Ana's most recent line when nothing waits for her", async () => {
    await open(exchange(), "@ana", []);
    expect(plate(/^DevOps/)).toHaveAttribute("aria-pressed", "true");
    expect(tags()).toEqual(["line-ana-devops"]);
    expect(screen.getByRole("heading", { name: "Who may ring DevOps" })).toBeInTheDocument();
  });

  it("clicking a plate moves the focus, the tags, the whitelist and the selection", async () => {
    await open(exchange(), "@ana", []);
    await userEvent.click(plate(/^SecOps/));
    expect(plate(/^SecOps/)).toHaveAttribute("aria-pressed", "true");
    expect(tags()).toEqual(["line-ana-secops"]);
    expect(screen.getByRole("heading", { name: "Who may ring SecOps" })).toBeInTheDocument();
    expect(within(screen.getByTestId("side-panel")).getByRole("heading", { level: 2 })).toHaveTextContent("Ana → SecOps");
    // an agent without lines: nothing selected, an empty whitelist
    await userEvent.click(plate(/^Wenn/));
    expect(screen.getByText("No one may ring Wenn yet.")).toBeInTheDocument();
    expect(screen.getByText("Pick a cord to read its line.")).toBeInTheDocument();
  });

  it("a tag selects its line and sets the ring; a whitelist row selects too; tags are not line-rows", async () => {
    await open(exchange(), "@finops");
    const tag = document.querySelector<HTMLElement>('[data-testid="line-tag"][data-line="line-ben-finops"]')!;
    await userEvent.click(tag);
    expect(tag).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByTestId("side-panel")).getByRole("heading", { level: 2 })).toHaveTextContent("Ben → FinOps");
    const rows = screen.getAllByTestId("line-row");
    expect(rows.map((r) => r.dataset.line)).toEqual(["line-ana-finops", "line-ben-finops"]); // waiting first, then possessed
    expect(rows[1]).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(rows[0]!);
    expect(within(screen.getByTestId("side-panel")).getByTestId("request-card")).toBeInTheDocument();
    expect(within(rows[0]!).getByTestId("status-chip")).toHaveTextContent("Pending approval");
    expect(within(rows[1]!).getByTestId("status-chip")).toHaveTextContent("Possessed");
  });

  it("Approve keeps the line selected and its agent focused, and the row reads Open", async () => {
    const be = exchange();
    await open(be, "@finops");
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.queryByTestId("request-card")).not.toBeInTheDocument());
    expect(plate(/^FinOps/)).toHaveAttribute("aria-pressed", "true");
    const row = screen.getAllByTestId("line-row").filter((r) => r.textContent?.includes("Ana → FinOps"));
    expect(row).toHaveLength(1);
    expect(row[0]).toHaveAttribute("aria-pressed", "true");
    expect(within(row[0]!).getByTestId("status-chip")).toHaveTextContent("Open");
  });

  it("the Cords | Grid toggle keeps the selection and the focus, and grid cells are bay-cells", async () => {
    await open(exchange(), "@ana", []);
    await userEvent.click(plate(/^SecOps/));
    await userEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    const sel = document.querySelector('[data-cell][aria-pressed="true"]');
    expect(sel).toHaveAttribute("data-cell", "@ana|@secops");
    expect(sel).toHaveAttribute("data-testid", "bay-cell");
    expect(screen.getByRole("heading", { name: "Who may ring SecOps" })).toBeInTheDocument();
    // selecting a cell in the grid moves the focus to its column
    await userEvent.click(document.querySelector<HTMLElement>('[data-cell="@ana|@devops"]')!);
    expect(screen.getByRole("heading", { name: "Who may ring DevOps" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cords" }));
    expect(plate(/^DevOps/)).toHaveAttribute("aria-pressed", "true");
    expect(tags()).toEqual(["line-ana-devops"]);
  });

  it("opens the sheet with To set to the focused agent from the whitelist", async () => {
    await open(exchange(), "@finops");
    await userEvent.click(screen.getByRole("button", { name: "+ Whitelist a caller" }));
    expect(await screen.findByRole("dialog", { name: "Patch a line" })).toBeInTheDocument();
  });
});

describe("the one-screen layout (spec 9)", () => {
  it("has the cabinet and a sticky rail with the line panel and the whitelist, in Cords and in Grid", async () => {
    await open(exchange(), "@finops");
    const check = () => {
      const split = screen.getByTestId("switchboard-split");
      const rail = within(split).getByTestId("switchboard-rail");
      expect(rail.className).toMatch(/sticky/);
      expect(rail.className).toContain("top-4");
      expect(rail.className).toContain("flex-[1_1_320px]");
      expect(rail.className).toContain("@min-[974px]:max-w-[360px]");
      expect(within(rail).getByTestId("side-panel")).toBeInTheDocument();
      expect(within(rail).getByRole("heading", { name: "Who may ring FinOps" })).toBeInTheDocument();
      expect(within(split).getByRole("heading", { name: "Board No. 1" }).closest("section")!.className).toContain("flex-[999_1_640px]");
    };
    check();
    await userEvent.click(within(screen.getByRole("group", { name: "Board view" })).getByRole("button", { name: "Grid" }));
    check();
  });
  it("the request card keeps its summary and reason but not the 'would hear' sentence", async () => {
    await open(exchange(), "@finops");
    const card = screen.getByTestId("request-card");
    expect(card).toHaveTextContent("Ana → FinOps · budget · YES/NO · 4 bits a week");
    expect(card).not.toHaveTextContent(/would hear/);
  });
  it("sizes the board face to 620px minimum and the sockets and plates to the spec", async () => {
    await open(exchange(), "@finops");
    expect(screen.getByTestId("board-face").className).toContain("min-w-[620px]");
    expect(plate(/^FinOps, Vault/).className).toContain("min-h-[34px]");
  });
});

describe("board labels never sit on the plates", () => {
  it("shows the engraved labels from 760px and the ghost text from 860px", () => {
    expect([759, 760].map(showLabels)).toEqual([false, true]);
    expect([859, 860].map(showGhost)).toEqual([false, true]);
    expect(showLabels(undefined) && showGhost(undefined)).toBe(true);
  });

  it.each([
    [700, false, false],
    [800, true, false],
    [900, true, true],
  ])("a %ipx face: labels %s, ghost text %s", async (w, labels, ghost) => {
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: w, height: w * 0.42, x: 0, y: 0, top: 0, left: 0, right: w, bottom: w * 0.42, toJSON() {} } as DOMRect);
    await open(exchange(), "@finops");
    await waitFor(() => expect(!!screen.queryByText("Agents · they answer")).toBe(labels));
    expect(!!screen.queryByText("Callers · they ask")).toBe(labels);
    expect(!!screen.queryByText("Spirit telephone · est. 1920")).toBe(labels);
    expect(!!screen.queryByText("No operator on duty.", { exact: false })).toBe(ghost);
    rect.mockRestore();
  });
});
