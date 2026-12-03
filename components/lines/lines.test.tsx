// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JACKS, fullText, line } from "../test-fixtures";
import { LinesTable } from "./lines-table";

describe("LinesTable", () => {
  const rows = [
    line({ id: "a", status: "OPEN", bitsLeft: "9.41", budgetBits: "12.00", bitsLeftMillibits: 9415, budgetMillibits: 12000 }),
    line({ id: "b", from: "@ben", status: "POSSESSED", askFirst: true }),
    line({ id: "c", from: "@wenn", status: "CLOSED" }),
  ];
  const t = (owns: string[], extra: Partial<Parameters<typeof LinesTable>[0]> = {}) => render(<LinesTable lines={rows} jacks={JACKS} owns={owns} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} {...extra} />);

  it("shows From → To, answers, bits as '9.41 of 12', a status chip and the ask-first icon", () => {
    t(["@finops"]);
    const r = screen.getAllByTestId("line-row");
    expect(r).toHaveLength(3);
    expect(within(r[0]!).getByText(fullText("Ana → FinOps"))).toBeInTheDocument();
    expect(within(r[0]!).getByText("9.41 of 12")).toBeInTheDocument();
    expect(within(r[0]!).getByTestId("status-chip")).toHaveTextContent("Open");
    expect(within(r[1]!).getByRole("img", { name: "Ask first: on" })).toBeInTheDocument();
    expect(within(r[0]!).getByRole("img", { name: "Ask first: off" })).toBeInTheDocument();
  });

  it("shows Release only on possessed lines and Close never on closed lines, to owners only", () => {
    t(["@finops"]);
    expect(screen.getAllByRole("button", { name: /^Release/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Close/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Close Wenn to FinOps" })).not.toBeInTheDocument();
  });

  it("shows no actions to a viewer who does not own the target", () => {
    t(["@ana"]);
    expect(screen.queryByRole("button", { name: /^(Release|Close)/ })).not.toBeInTheDocument();
  });

  it("shows column headings once, and keeps them for screen readers in later tables", () => {
    const { container, rerender } = render(<LinesTable lines={rows} jacks={JACKS} owns={[]} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} />);
    expect(container.querySelector("thead")).not.toHaveClass("sr-only");
    rerender(<LinesTable lines={rows} jacks={JACKS} owns={[]} showHead={false} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} />);
    expect(container.querySelector("thead")).toHaveClass("sr-only");
    expect(screen.getByRole("columnheader", { name: /Allowed answers/ })).toBeInTheDocument();
  });

  it("says what is empty in the words it is given", () => {
    render(<LinesTable lines={[]} jacks={JACKS} owns={[]} emptyText="No callers are whitelisted on FinOps yet." onOpen={() => {}} onClose={() => {}} onRelease={() => {}} />);
    expect(screen.getByText("No callers are whitelisted on FinOps yet.")).toBeInTheDocument();
  });

  it("says 'No lines yet. Number, please?' when empty", () => {
    render(<LinesTable lines={[]} jacks={JACKS} owns={[]} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} />);
    expect(screen.getByText("No lines yet. Number, please?")).toBeInTheDocument();
  });
});
