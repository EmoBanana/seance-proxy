// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ModelView } from "@/lib/types";
import { Atmosphere } from "./atmosphere";
import { Nav } from "./nav";
import { SideMenu } from "./side-menu";
import { ModelChip } from "./model-chip";
import { SandboxBanner } from "./sandbox-banner";
import { FamiliarChip, ModeBadge, SlackChip } from "./status-chips";
import { ViewerSwitch } from "./viewer-switch";

const model = (o: Partial<ModelView>): ModelView => ({ provider: "gemini", model: "gemma-4-26b-a4b-it", status: "ok", ...o });

describe("ModelChip", () => {
  it("is teal with the model name when it answers", () => {
    render(<ModelChip model={model({})} />);
    const c = screen.getByTestId("model-chip");
    expect(c).toHaveTextContent("gemma-4-26b-a4b-it");
    expect(c).toHaveAttribute("data-tone", "teal");
  });
  it('is amber "Rules" when there is no provider', () => {
    render(<ModelChip model={model({ provider: "rules", model: "rules", status: "rules" })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("Rules");
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "amber");
  });
  it("is amber Rules when today's quota is used up, even though the provider is gemini", () => {
    render(<ModelChip model={model({ quotaLeftToday: 0, quotaExhausted: true })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("Rules");
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "amber");
  });
  it("is neutral, with the status in words, when down or not called yet", () => {
    const { rerender } = render(<ModelChip model={model({ status: "down" })} />);
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "muted");
    expect(screen.getByTestId("model-chip")).toHaveTextContent("not answering");
    rerender(<ModelChip model={model({ status: "unknown" })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("not called yet");
  });
});

describe("Slack, Familiar and mode chips", () => {
  it("hides Slack in sandbox", () => {
    const { container } = render(<SlackChip mode="sandbox" online={true} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows Slack connected or not connected locally", () => {
    const { rerender } = render(<SlackChip mode="local" online={true} />);
    expect(screen.getByTestId("slack-chip")).toHaveTextContent("connected");
    rerender(<SlackChip mode="local" online={false} />);
    expect(screen.getByTestId("slack-chip")).toHaveTextContent("not connected");
  });
  it("Familiar is online when any familiar polled, offline otherwise", () => {
    const { rerender } = render(<FamiliarChip familiar={{ "@wenn": true }} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("online");
    rerender(<FamiliarChip familiar={{ "@wenn": false }} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("offline");
    rerender(<FamiliarChip familiar={undefined} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("offline");
  });
  it("mode badge says Local or Sandbox", () => {
    const { rerender } = render(<ModeBadge mode="local" />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Local");
    rerender(<ModeBadge mode="sandbox" />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Sandbox · sample data");
  });
});

describe("SandboxBanner", () => {
  it("has both texts", () => {
    const { rerender } = render(<SandboxBanner quotaExhausted={false} />);
    expect(screen.getByTestId("sandbox-banner")).toHaveTextContent("Sandbox · sample files · Gemma 4 via the Gemini API. The full version runs Gemma 4 locally on a Mac, with Slack and Kiro Crew.");
    rerender(<SandboxBanner quotaExhausted />);
    expect(screen.getByTestId("sandbox-banner")).toHaveTextContent("Daily model quota used up · answering with rules until midnight Pacific time.");
  });
});

describe("ViewerSwitch", () => {
  it("offers Admin locally and not in sandbox", () => {
    const { rerender } = render(<ViewerSwitch mode="local" viewer="admin" onChange={() => {}} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Admin", "Ana", "Ben", "Wenn", "FinOps", "SecOps"]);
    rerender(<ViewerSwitch mode="sandbox" viewer="@ana" onChange={() => {}} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Ana", "Ben", "Wenn", "FinOps", "SecOps"]);
  });
  it("reports the chosen jack", async () => {
    const onChange = vi.fn();
    render(<ViewerSwitch mode="sandbox" viewer="@ana" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Viewing as" }), "@finops");
    expect(onChange).toHaveBeenCalledWith("@finops");
  });
});

describe("Nav", () => {
  it("groups the pages under The exchange, Below ground and Back office, each with its hint", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Switchboardwho may ring whom", "Live callsthe line", "Secretsthe vault", "Quarantinethe crypt", "Audit logthe ledger", "Settingsthe operator’s desk"]);
    expect(screen.getAllByText(/^(The exchange|Below ground|Back office)$/).map((g) => g.textContent)).toEqual(["The exchange", "Below ground", "Back office"]);
    expect(screen.getByRole("link", { name: /^Switchboard/ })).toHaveAttribute("href", "/lines");
    expect(screen.getByRole("link", { name: /^Live calls/ })).toHaveAttribute("href", "/calls");
    expect(screen.getByRole("link", { name: /^Settings/ })).toHaveAttribute("href", "/settings");
  });
  it("marks only the current page with aria-current", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getByRole("link", { name: /^Secrets/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page")).toHaveLength(1);
  });
  it("Switchboard is current on /lines and below it, and nothing is current on the landing page", () => {
    const { rerender } = render(<Nav pathname="/lines" />);
    expect(screen.getByRole("link", { name: /^Switchboard/ })).toHaveAttribute("aria-current", "page");
    rerender(<Nav pathname="/" />);
    expect(screen.getAllByRole("link").some((l) => l.hasAttribute("aria-current"))).toBe(false);
  });
  it("shows an amber 'n waiting' badge on the Switchboard and a red count on Quarantine, only when there is something", () => {
    const { rerender } = render(<Nav pathname="/lines" badges={{ waiting: 2, possessed: 1 }} />);
    expect(screen.getByTestId("badge-waiting")).toHaveTextContent("2 waiting");
    expect(screen.getByRole("link", { name: /^Switchboard.*2 waiting/ })).toBeInTheDocument();
    expect(screen.getByTestId("badge-possessed")).toHaveTextContent("1");
    expect(screen.getByRole("link", { name: /^Quarantine.*1$/ })).toBeInTheDocument();
    rerender(<Nav pathname="/lines" badges={{ waiting: 0, possessed: 0 }} />);
    expect(screen.queryByTestId("badge-waiting")).not.toBeInTheDocument();
    expect(screen.queryByTestId("badge-possessed")).not.toBeInTheDocument();
  });
  it("keeps every link at least 48px high", () => {
    render(<Nav pathname="/lines" />);
    for (const l of screen.getAllByRole("link")) expect(l.className).toContain("min-h-12");
  });
});

describe("SideMenu", () => {
  const s = { mode: "sandbox" as const, model: model({ provider: "rules", model: "rules", status: "rules" }), viewer: "@ana", setViewer: () => {}, state: { requests: [], approvals: [], owns: ["@ana"], lines: [], status: { slack: { online: false }, familiar: {} } } as never };
  it("has the wordmark, the Plug in an agent button, the groups, the status lamps, the viewer switch and the mode badge", () => {
    render(<SideMenu s={s} pathname="/calls" />);
    expect(screen.getByRole("link", { name: /Séance Proxy/ })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Plug in an agent" })).toHaveAttribute("href", "/agents/new");
    expect(screen.getByRole("navigation", { name: "The exchange" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Exchange status" })).getByTestId("model-chip")).toHaveTextContent("Spirit model · Rules");
    expect(screen.getByTestId("familiar-chip")).toBeInTheDocument();
    expect(screen.queryByTestId("slack-chip")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Viewing as" })).toHaveValue("@ana");
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Sandbox · sample data");
  });
  it("marks Plug in an agent as current on /agents/new", () => {
    render(<SideMenu s={s} pathname="/agents/new" />);
    expect(screen.getByRole("link", { name: "Plug in an agent" })).toHaveAttribute("aria-current", "page");
  });
});

describe("Atmosphere", () => {
  it("is hidden from assistive tech, never takes a click, and sits above the content", () => {
    render(<Atmosphere />);
    const a = screen.getByTestId("atmosphere");
    expect(a).toHaveAttribute("aria-hidden", "true");
    expect(a).toHaveClass("pointer-events-none", "fixed", "inset-0", "z-40");
    expect(a.querySelector("feTurbulence")).toHaveAttribute("baseFrequency", "0.85");
    expect(a.querySelectorAll(".atm-orb")).toHaveLength(4);
    expect(a.querySelector("a, button, input, [tabindex]")).toBeNull();
  });
});
