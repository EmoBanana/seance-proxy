// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Builder } from "@/components/builder/builder";
import { backend } from "@/components/test-backend";
import { SeanceProvider } from "@/lib/seance-context";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/", useRouter: () => ({ push() {}, replace() {} }) }));

const open = () => render(<SeanceProvider fetchImpl={backend().fetch}><Builder /></SeanceProvider>);
const RAW = /Invalid string|must match pattern|owner:/;

describe("Plug in an agent: issues only after the person has done something", () => {
  it("a fresh page shows no issues and never raw schema text, and Download waits with a muted line", () => {
    const { container } = open();
    expect(screen.queryByRole("alert", { name: "Things to fix" })).toBeNull();
    expect(container.textContent).not.toMatch(RAW);
    expect(container.textContent).not.toMatch(/needs an @/);
    expect(screen.getByText("Fix the marked fields to download.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download vault-policy/ })).toBeDisabled();
  });

  it("touching the handle field with 'finops' shows the plain handle message", async () => {
    const { container } = open();
    await userEvent.click(screen.getByRole("button", { name: /Nameplate/ }));
    const handle = screen.getByLabelText("Jack handle");
    await userEvent.clear(handle);
    await userEvent.type(handle, "finops");
    expect(screen.queryByRole("alert", { name: "Things to fix" })).toBeNull();
    await userEvent.tab();
    expect(screen.getAllByText("Start with @, then letters, digits, - or _ (like @finops).").length).toBeGreaterThan(0);
    expect(screen.getByRole("alert", { name: "Things to fix" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(RAW);
  });

  it("Next reveals every issue, still in plain words", async () => {
    const { container } = open();
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    const box = screen.getByRole("alert", { name: "Things to fix" });
    expect(box).toHaveTextContent("Give the jack a name.");
    expect(box).toHaveTextContent("Pick an owner like @finops.");
    expect(container.textContent).not.toMatch(RAW);
  });
});
