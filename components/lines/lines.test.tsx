// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { JACKS, fullText, line } from "../test-fixtures";
import { LinePanel } from "./line-panel";
import { LinesTable } from "./lines-table";
import { RequestsStrip } from "./requests-strip";
import { SeanceTable } from "./seance-table";

const REQ = line({ id: "line-ana-finops", status: "REQUESTED", reason: "Client X asked whether we can fund a tools upgrade.", budgetMillibits: 4000, budgetBits: "4.00", bitsLeft: "4.00", allowedAnswers: ["YES", "NO"] });
const noop = async () => {};

describe("RequestsStrip", () => {
  it("shows the card with the summary and the reason, for the target's owner", () => {
    render(<RequestsStrip requests={[REQ]} owns={["@finops"]} jacks={JACKS} onApprove={noop} onDecline={noop} />);
    expect(screen.getByText(fullText("Ana → FinOps · budget · YES/NO · 4 bits a week"))).toBeInTheDocument();
    expect(screen.getByText(/Client X asked/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline" })).toBeInTheDocument();
  });

  it("is absent for a viewer who owns no requested line's target", () => {
    const { container } = render(<RequestsStrip requests={[REQ]} owns={["@ana"]} jacks={JACKS} onApprove={noop} onDecline={noop} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("approves as asked: nothing changed, nothing sent", async () => {
    const onApprove = vi.fn(noop);
    render(<RequestsStrip requests={[REQ]} owns={["@finops"]} jacks={JACKS} onApprove={onApprove} onDecline={noop} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", {});
  });

  it("sends only what the owner tightened: fewer bits and ask-first on", async () => {
    const onApprove = vi.fn(noop);
    render(<RequestsStrip requests={[REQ]} owns={["@finops"]} jacks={JACKS} onApprove={onApprove} onDecline={noop} />);
    const slider = screen.getByRole("slider", { name: "Bits per week" });
    expect(slider).toHaveAttribute("max", "4");
    fireEvent.change(slider, { target: { value: "2" } });
    await userEvent.click(screen.getByRole("switch", { name: "Ask before answering" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", { budgetBits: 2, askFirst: true });
  });

  it("cannot drop below two allowed answers", async () => {
    const onApprove = vi.fn(noop);
    const three = { ...REQ, allowedAnswers: ["YES", "NO", "NEEDS_REVIEW"] };
    render(<RequestsStrip requests={[three]} owns={["@finops"]} jacks={JACKS} onApprove={onApprove} onDecline={noop} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Allow NEEDS_REVIEW" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", { allowedAnswers: ["YES", "NO"] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Allow NO" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Keep at least two allowed answers.");
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("keeps ask-first on when the request had it on", () => {
    render(<RequestsStrip requests={[{ ...REQ, askFirst: true }]} owns={["@finops"]} jacks={JACKS} onApprove={noop} onDecline={noop} />);
    expect(screen.getByRole("switch", { name: "Ask before answering" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Ask before answering" })).toBeChecked();
  });

  it("shows the server's message and leaves the card when approval is rejected", async () => {
    const onApprove = vi.fn(async () => {
      throw new Error("That would loosen the line.");
    });
    render(<RequestsStrip requests={[REQ]} owns={["@finops"]} jacks={JACKS} onApprove={onApprove} onDecline={noop} />);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That would loosen the line.");
    expect(screen.getByTestId("request-card")).toBeInTheDocument();
  });

  it("Decline calls onDecline", async () => {
    const onDecline = vi.fn(noop);
    render(<RequestsStrip requests={[REQ]} owns={["@finops"]} jacks={JACKS} onApprove={noop} onDecline={onDecline} />);
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(onDecline).toHaveBeenCalledWith("line-ana-finops");
  });
});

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

  it("says 'No lines yet. Number, please?' when empty", () => {
    render(<LinesTable lines={[]} jacks={JACKS} owns={[]} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} />);
    expect(screen.getByText("No lines yet. Number, please?")).toBeInTheDocument();
  });
});

describe("SeanceTable", () => {
  const lines = [line({ id: "open", status: "OPEN" }), line({ id: "req", from: "@ben", status: "REQUESTED" }), line({ id: "dead", from: "@wenn", status: "DEAD" }), line({ id: "closed", from: "@secops", to: "@devops", status: "CLOSED" })];

  it("gives every seat an accessible name and marks ringing", () => {
    render(<SeanceTable jacks={JACKS} lines={lines} ringing={new Set(["@finops"])} onOpen={() => {}} />);
    expect(screen.getAllByTestId("seat")).toHaveLength(6);
    expect(screen.getByRole("img", { name: "Ana, person, 1 open line" })).toBeInTheDocument();
    const fin = screen.getByRole("img", { name: /^FinOps, team, 1 open line, ringing$/ });
    expect(fin).toHaveAttribute("data-ringing", "true");
    expect(screen.getByRole("img", { name: "Ben, person, 0 open lines" })).toHaveAttribute("data-ringing", "false");
  });

  it("draws open, requested and dead threads and no thread for a closed line", () => {
    render(<SeanceTable jacks={JACKS} lines={lines} ringing={new Set()} onOpen={() => {}} />);
    const threads = screen.getAllByTestId("thread");
    expect(threads.map((x) => x.getAttribute("data-status")).sort()).toEqual(["DEAD", "OPEN", "REQUESTED"]);
    expect(screen.getByRole("button", { name: "Open line, Ana to FinOps, 4 of 4 bits left" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Requested line, Ben to FinOps/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Dead line, Wenn to FinOps/ })).toBeInTheDocument();
  });

  it("opens a thread with Enter and with Space, and shows allowed answers and bits left on focus", async () => {
    const onOpen = vi.fn();
    render(<SeanceTable jacks={JACKS} lines={lines} ringing={new Set()} onOpen={onOpen} />);
    const open = screen.getByRole("button", { name: /^Open line, Ana to FinOps/ });
    await act(async () => open.focus());
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("YES/NO");
    expect(tip).toHaveTextContent("4 of 4 bits left");
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenCalledWith(lines[0]);
  });

  it("a thread whose line becomes possessed glitches, then disappears", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<SeanceTable jacks={JACKS} lines={[line({ id: "x", status: "OPEN" })]} ringing={new Set()} onOpen={() => {}} />);
    rerender(<SeanceTable jacks={JACKS} lines={[line({ id: "x", status: "POSSESSED" })]} ringing={new Set()} onOpen={() => {}} />);
    expect(screen.getByTestId("thread")).toHaveAttribute("data-status", "POSSESSED");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(screen.queryByTestId("thread")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("a line already possessed on first render is not drawn", () => {
    render(<SeanceTable jacks={JACKS} lines={[line({ status: "POSSESSED" })]} ringing={new Set()} onOpen={() => {}} />);
    expect(screen.queryByTestId("thread")).not.toBeInTheDocument();
  });
});

describe("LinePanel", () => {
  it("shows the line and the owner's actions", async () => {
    const onRelease = vi.fn();
    render(<LinePanel line={line({ status: "POSSESSED" })} jacks={JACKS} owns={["@finops"]} onClose={() => {}} onRelease={onRelease} onDismiss={() => {}} />);
    const d = screen.getByRole("dialog");
    expect(within(d).getByText(fullText("Ana → FinOps"))).toBeInTheDocument();
    await userEvent.click(within(d).getByRole("button", { name: "Release" }));
    expect(onRelease).toHaveBeenCalledWith("line-1");
  });
  it("hides actions from non-owners", () => {
    render(<LinePanel line={line()} jacks={JACKS} owns={[]} onClose={() => {}} onRelease={() => {}} onDismiss={() => {}} />);
    expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Release" })).not.toBeInTheDocument();
  });
});
