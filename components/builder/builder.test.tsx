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
    expect(screen.getByText("Finish each step to download.")).toBeInTheDocument();
    expect(screen.queryByText("Fix the marked fields to download.")).toBeNull();
    expect(screen.getByRole("button", { name: /Download vault-policy/ })).toBeDisabled();
  });

  it("once an issue is shown, the hint above Download reads 'Fix the marked fields to download.'", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: /Nameplate/ }));
    await userEvent.click(screen.getByLabelText("Name on the board"));
    await userEvent.tab();
    expect(screen.getAllByText("Give the jack a name.").length).toBeGreaterThan(0);
    expect(screen.getByText("Fix the marked fields to download.")).toBeInTheDocument();
    expect(screen.queryByText("Finish each step to download.")).toBeNull();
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

  it("Next on step 1 leaves step 2 calm until a field is touched or Next is pressed on step 2", async () => {
    const { container } = open();
    const next = () => userEvent.click(screen.getByRole("button", { name: /Next/ }));
    await next();
    expect(screen.getByRole("heading", { name: "Engrave the nameplate" })).toBeInTheDocument();
    expect(screen.queryByText("Give the jack a name.")).toBeNull();
    expect(screen.queryByText("Pick an owner like @finops.")).toBeNull();
    expect(screen.queryByRole("alert", { name: "Things to fix" })).toBeNull();
    expect(screen.getByLabelText("Name on the board")).not.toHaveAttribute("aria-invalid");

    // touching one field shows only that field's message
    await userEvent.click(screen.getByLabelText("Name on the board"));
    await userEvent.tab();
    expect(screen.getAllByText("Give the jack a name.").length).toBeGreaterThan(0);
    expect(screen.queryByText("Pick an owner like @finops.")).toBeNull();

    // Next on step 2 marks every field of step 2, and step 3 starts calm
    await next();
    const box = screen.getByRole("alert", { name: "Things to fix" });
    expect(box).toHaveTextContent("Give the jack a name.");
    expect(box).toHaveTextContent("Pick an owner like @finops.");
    expect(container.textContent).not.toMatch(RAW);
    await userEvent.click(screen.getByRole("button", { name: /Nameplate/ }));
    expect(screen.getAllByText("Pick an owner like @finops.").length).toBe(2); // next to the field and in the preview
  });
});
