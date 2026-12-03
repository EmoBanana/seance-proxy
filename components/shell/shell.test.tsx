// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { JACKS } from "../test-fixtures";
import { Atmosphere } from "./atmosphere";
import { Nav } from "./nav";
import { SideMenu } from "./side-menu";
import { ViewerSwitch } from "./viewer-switch";

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

describe("ViewerSwitch", () => {
  it("offers the jacks from state, DevOps included, and Admin locally only", () => {
    const { rerender } = render(<ViewerSwitch mode="local" jacks={JACKS} viewer="admin" onChange={() => {}} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Wenn", "Ana", "Ben", "FinOps", "SecOps", "DevOps", "Admin"]);
    rerender(<ViewerSwitch mode="sandbox" jacks={JACKS} viewer="@ana" onChange={() => {}} />);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Wenn", "Ana", "Ben", "FinOps", "SecOps", "DevOps"]);
  });
  it("reports the chosen jack", async () => {
    const onChange = vi.fn();
    render(<ViewerSwitch mode="sandbox" jacks={JACKS} viewer="@ana" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Viewing as" }), "@finops");
    expect(onChange).toHaveBeenCalledWith("@finops");
  });
});

describe("Nav", () => {
  const PAIRS = [
    ["Switchboard", "who rings whom", "/lines"],
    ["The Line", "live calls", "/calls"],
    ["The Vault", "secrets", "/secrets"],
    ["The Crypt", "quarantine", "/quarantine"],
    ["The Ledger", "audit log", "/audit"],
    ["The Desk", "settings", "/settings"],
  ] as const;
  it("groups the pages under The exchange, Below ground and Back office, each link with a spooky label and a plain hint", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getAllByTestId("nav-group").map((g) => g.textContent)).toEqual(["The exchange", "Below ground", "Back office"]);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(PAIRS.map((p) => p[2]));
    for (const [label, hint] of PAIRS) expect(screen.getByRole("link", { name: `${label} ${hint}` })).toBeInTheDocument();
  });
  it("keeps the plain names in every accessible name, so links are found by Switchboard, Live calls, Secrets, Quarantine and Audit log", () => {
    render(<Nav pathname="/" />);
    for (const n of ["Switchboard", "Live calls", "Secrets", "Quarantine", "Audit log", "Settings"]) expect(screen.getAllByRole("link", { name: new RegExp(n, "i") })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "The Crypt quarantine" })).toBeInTheDocument();
  });
  it("has an 8px lamp instead of an icon: ecto with a glow when active, brown otherwise", () => {
    render(<Nav pathname="/calls" />);
    for (const l of screen.getAllByRole("link")) expect(l.querySelector("svg")).toBeNull();
    const lamps = screen.getAllByTestId("nav-lamp");
    expect(lamps).toHaveLength(6);
    expect(lamps[1]).toHaveClass("bg-ecto", "h-2", "w-2");
    expect(lamps[0]).toHaveClass("bg-[#5A4635]");
  });
  it("marks only the current page with aria-current, with the active look", () => {
    render(<Nav pathname="/secrets" />);
    const on = screen.getByRole("link", { name: /secrets/i });
    expect(on).toHaveAttribute("aria-current", "page");
    expect(on.className).toContain("bg-[#2B1B12]");
    expect(on.className).toContain("shadow-[inset_0_0_0_1px_#6B4A2B");
    expect(screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page")).toHaveLength(1);
  });
  it("Switchboard is current on /lines and below it, and nothing is current on the landing page", () => {
    const { rerender } = render(<Nav pathname="/lines" />);
    expect(screen.getByRole("link", { name: /switchboard/i })).toHaveAttribute("aria-current", "page");
    rerender(<Nav pathname="/" />);
    expect(screen.getAllByRole("link").some((l) => l.hasAttribute("aria-current"))).toBe(false);
  });
  it("shows round count pills, the number only: amber for waiting, red for possessed, only when there is something", () => {
    const { rerender } = render(<Nav pathname="/lines" badges={{ waiting: 2, possessed: 1 }} />);
    expect(screen.getByTestId("badge-waiting")).toHaveTextContent(/^2$/);
    expect(screen.getByTestId("badge-waiting")).toHaveClass("rounded-full", "bg-amber");
    expect(screen.getByTestId("badge-possessed")).toHaveTextContent(/^1$/);
    expect(screen.getByTestId("badge-possessed")).toHaveClass("rounded-full", "bg-possessed");
    rerender(<Nav pathname="/lines" badges={{ waiting: 0, possessed: 0 }} />);
    expect(screen.queryByTestId("badge-waiting")).not.toBeInTheDocument();
    expect(screen.queryByTestId("badge-possessed")).not.toBeInTheDocument();
  });
  it("hides group labels and hints from sight under 820px but keeps them in the accessible names", () => {
    render(<Nav pathname="/lines" />);
    for (const g of screen.getAllByTestId("nav-group")) expect(g).toHaveClass("max-[819px]:sr-only");
    expect(screen.getByText("live calls")).toHaveClass("max-[819px]:sr-only");
  });
});

describe("SideMenu", () => {
  const s = { mode: "sandbox" as const, viewer: "@ana", setViewer: () => {}, state: { requests: [], approvals: [], owns: ["@ana"], lines: [], status: { slack: { online: false }, familiar: {} } } as never };
  it("has the wordmark with its tagline, Plug in an agent, six links and, at the bottom, only the viewer switch", () => {
    const { container } = render(<SideMenu s={s} pathname="/calls" />);
    expect(screen.getByRole("link", { name: /Séance Proxy/ })).toHaveAttribute("href", "/");
    expect(screen.getByText("The Midnight Exchange")).toBeInTheDocument();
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
  it("is 200px wide with the spec 9 padding, and the Plug in an agent button is 36px high", () => {
    const { container } = render(<SideMenu s={s} pathname="/calls" />);
    expect(container.firstElementChild?.className).toContain("px-3 ");
    expect(screen.getByRole("link", { name: "Plug in an agent" }).className).toContain("min-h-9");
    expect(readFileSync(path.resolve(__dirname, "shell.tsx"), "utf8")).toContain("min-[820px]:w-[200px]");
  });
  it("has the spec 9 sizes: 38px links, 15px labels, 11px hints, 18px badges, a 28px logo", () => {
    render(<SideMenu s={s} pathname="/calls" />);
    const link = screen.getByRole("link", { name: /^Switchboard/ });
    expect(link.className).toContain("min-h-[38px]");
    expect(link.querySelector("span.font-engraved")!.className).toContain("text-[15px]");
    expect(link.querySelector("span.text-muted")!.className).toContain("text-[11px]");
    expect(document.querySelector("svg")!).toHaveAttribute("width", "28");
  });
  it("says 'See it as someone else.' under Viewing as, without changing the select's name", () => {
    render(<SideMenu s={s} pathname="/calls" />);
    const select = screen.getByRole("combobox", { name: "Viewing as" });
    expect(screen.getByText("See it as someone else.")).toHaveAttribute("id", select.getAttribute("aria-describedby"));
    expect(select).toHaveAccessibleDescription("See it as someone else.");
    expect(select.className).toContain("h-[34px]");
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
  it("is a vignette, a fog band, jittering grain and four rising orbs", () => {
    render(<Atmosphere />);
    const a = screen.getByTestId("atmosphere");
    expect(a.querySelector(".atm-vignette")).not.toBeNull();
    expect(a.querySelector(".atm-fog")).not.toBeNull();
    expect(a.querySelector("feTurbulence")).toHaveAttribute("baseFrequency", "0.85");
    expect(a.querySelectorAll(".atm-orb")).toHaveLength(4);
    for (const k of ["sp-orb", "sp-grain", "sp-breathe", "sp-breathe-red", "sp-haunt", "sp-current"]) expect(css).toContain(`@keyframes ${k}`);
    expect(css).toMatch(/\.atm-grain\s*\{[^}]*sp-grain 1\.4s steps\(4\) infinite/);
    expect(css).toMatch(/\.atm-fog\s*\{[^}]*blur\(22px\)/);
    expect(css).toMatch(/\.atm-vignette\s*\{[^}]*rgba\(0, 0, 0, 0\.6\)/);
  });
});
