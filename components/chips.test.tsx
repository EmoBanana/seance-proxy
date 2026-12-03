// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnswerChip } from "./answer-chip";
import { DecisionChip } from "./decision-chip";
import { StatusChip } from "./status-chip";

const ROWS: [string, string, string, string][] = [
  // decision, status, label, tone
  ["DELIVERED", "ANSWERED", "Answered", "teal"],
  ["REPEAT", "ANSWERED", "Repeat", "muted"],
  ["DUPLICATE", "ANSWERED", "Repeat", "muted"],
  ["ALREADY_KNOWN", "ANSWERED", "Already known", "muted"],
  ["CONNECT", "PENDING", "Ringing", "amber"],
  ["PENDING_APPROVAL", "PENDING", "Pending approval", "amber"],
  ["LINE_PENDING", "REFUSED", "Pending approval", "amber"],
  ["NOT_ANSWERABLE", "REFUSED", "Not answerable", "muted"],
  ["REFUSED_FLOOR", "REFUSED", "Refused · floor", "red"],
  ["SEALED", "REFUSED", "Sealed", "muted"],
  ["TOPIC_BLOCKED", "REFUSED", "Topic blocked", "muted"],
  ["DEAD_LINE", "REFUSED", "Dead", "slate"],
  ["POSSESSED", "REFUSED", "Possessed", "red"],
  ["NOT_ANSWERING", "REFUSED", "Not answering", "muted"],
  ["REJECTED_VALUE", "REFUSED", "Not answering", "muted"],
  ["NO_LINE", "REFUSED", "No line", "muted"],
  ["CLOSED", "REFUSED", "Closed", "slate"],
];

describe("DecisionChip", () => {
  it.each(ROWS)("%s (%s) reads %s in tone %s", (decision, status, label, tone) => {
    render(<DecisionChip result={{ decision, status } as never} />);
    const chip = screen.getByTestId("decision-chip");
    expect(chip).toHaveTextContent(label);
    expect(chip).toHaveAttribute("data-tone", tone);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
  it("a CONNECT that is not pending is not shown as ringing", () => {
    render(<DecisionChip result={{ decision: "CONNECT", status: "REFUSED" } as never} />);
    expect(screen.getByTestId("decision-chip")).toHaveTextContent("Not answering");
  });
});

describe("StatusChip", () => {
  it.each([
    ["OPEN", "Open", "teal"],
    ["REQUESTED", "Pending approval", "amber"],
    ["DEAD", "Dead", "slate"],
    ["POSSESSED", "Possessed", "red"],
    ["CLOSED", "Closed", "slate"],
  ] as const)("%s reads %s", (status, label, tone) => {
    render(<StatusChip status={status} />);
    const c = screen.getByTestId("status-chip");
    expect(c).toHaveTextContent(label);
    expect(c).toHaveAttribute("data-tone", tone);
  });
  it("has a plain-language title", () => {
    render(<StatusChip status="DEAD" />);
    expect(screen.getByTestId("status-chip")).toHaveAttribute("title", "Out of bits until Monday.");
  });
});

describe("AnswerChip", () => {
  it("shows the value", () => {
    render(<AnswerChip value="QUOTE_RM12K" />);
    expect(screen.getByTestId("answer-chip")).toHaveTextContent("QUOTE_RM12K");
  });
  it("a decision chip is a rubber stamp, inked by the decision", () => {
    render(<DecisionChip result={{ decision: "DELIVERED", status: "ANSWERED" } as never} />);
    expect(screen.getByTestId("decision-chip")).toHaveClass("stamp");
    expect(screen.getByTestId("decision-chip")).toHaveStyle({ color: "#0B5E41" });
  });
});
