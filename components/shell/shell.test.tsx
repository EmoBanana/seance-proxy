// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Atmosphere } from "./atmosphere";
import { Nav } from "./nav";
import { SideMenu } from "./side-menu";
import { ViewerSwitch } from "./viewer-switch";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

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
  it("has six plain links and nothing else: no hints and no group labels", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Switchboard", "Live calls", "Secrets", "Quarantine", "Audit log", "Settings"]);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/lines", "/calls", "/secrets", "/quarantine", "/audit", "/settings"]);
    for (const name of ["Switchboard", "Live calls", "Secrets", "Quarantine", "Audit log", "Settings"]) expect(screen.getByRole("link", { name })).toBeInTheDocument();
    expect(screen.queryByText(/The exchange|Below ground|Back office|who may ring whom|the crypt|the ledger/)).not.toBeInTheDocument();
  });
  it("gives every link a lucide icon", () => {
    render(<Nav pathname="/" />);
    for (const l of screen.getAllByRole("link")) expect(l.querySelector("svg.lucide")).not.toBeNull();
  });
  it("marks only the current page with aria-current", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getByRole("link", { name: "Secrets" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page")).toHaveLength(1);
  });
  it("Switchboard is current on /lines and below it, and nothing is current on the landing page", () => {
    const { rerender } = render(<Nav pathname="/lines" />);
    expect(screen.getByRole("link", { name: "Switchboard" })).toHaveAttribute("aria-current", "page");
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
  const s = { mode: "sandbox" as const, viewer: "@ana", setViewer: () => {}, state: { requests: [], approvals: [], owns: ["@ana"], lines: [], status: { slack: { online: false }, familiar: {} } } as never };
  it("has the wordmark without a tagline, Plug in an agent, six links and, at the bottom, only the viewer switch", () => {
    const { container } = render(<SideMenu s={s} pathname="/calls" />);
    expect(screen.getByRole("link", { name: /Séance Proxy/ })).toHaveAttribute("href", "/");
    expect(screen.queryByText("The Midnight Exchange")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plug in an agent" })).toHaveAttribute("href", "/agents/new");
    expect(within(screen.getByRole("navigation", { name: "The exchange" })).getAllByRole("link")).toHaveLength(6);
    expect(screen.getByRole("combobox", { name: "Viewing as" })).toHaveValue("@ana");
    expect(container.querySelectorAll("select")).toHaveLength(1);
  });
  it("has no status lamps, no mode badge and no banner", () => {
    render(<SideMenu s={s} pathname="/calls" />);
    for (const id of ["model-chip", "slack-chip", "familiar-chip", "mode-badge", "sandbox-banner"]) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Exchange status" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sandbox|Local|Spirit model|Slack|Familiar/)).not.toBeInTheDocument();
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
    expect(a.querySelector("a, button, input, [tabindex]")).toBeNull();
  });
  it("is a vignette, a fog band and static grain: no orbs, no jitter", () => {
    render(<Atmosphere />);
    const a = screen.getByTestId("atmosphere");
    expect(a.querySelector(".atm-vignette")).not.toBeNull();
    expect(a.querySelector(".atm-fog")).not.toBeNull();
    expect(a.querySelector("feTurbulence")).toHaveAttribute("baseFrequency", "0.85");
    expect(a.querySelector(".atm-orb")).toBeNull();
    expect(css).not.toMatch(/sp-orb|sp-grain|sp-breathe/);
    expect(/\.atm-grain\s*\{[^}]*animation/.test(css)).toBe(false);
    expect(/\.atm-fog\s*\{[^}]*sp-fog 30s/.test(css)).toBe(true);
  });
});
