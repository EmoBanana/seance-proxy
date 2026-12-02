// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { bitsHelper, SEALED_MESSAGE, serverMessage, validateNewLine, normaliseAnswer } from "@/lib/new-line";
import { JACKS } from "../test-fixtures";
import { NewLineForm } from "./new-line-form";

const SEALED = { everyone: ["layoff", "salary"], byJack: { "@secops": ["breach"] } };

function setup(over: Partial<React.ComponentProps<typeof NewLineForm>> = {}) {
  const onSubmit = vi.fn(async () => {});
  render(<NewLineForm viewer="@ana" owns={["@ana"]} jacks={JACKS} sealed={SEALED} onSubmit={onSubmit} {...over} />);
  return { onSubmit };
}
const choose = (label: string, value: string) => userEvent.selectOptions(screen.getByLabelText(label), value);
const addTopic = async (t: string) => {
  await userEvent.type(screen.getByLabelText("Topics"), `${t}{Enter}`);
};

describe("NewLineForm: open versus request", () => {
  it("says Open line when the viewer owns the target, and asks no reason", async () => {
    setup({ viewer: "@finops", owns: ["@finops"] });
    await choose("To", "@finops");
    expect(screen.getByRole("button", { name: "Open line" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Why do you need it?")).not.toBeInTheDocument();
  });

  it("says Request line otherwise, with a required reason", async () => {
    setup();
    await choose("To", "@finops");
    expect(screen.getByRole("button", { name: "Request line" })).toBeInTheDocument();
    expect(screen.getByLabelText("Why do you need it?")).toBeInTheDocument();
  });

  it("fixes From to the viewer when requesting, but not when opening", async () => {
    setup();
    await choose("To", "@finops");
    expect(screen.getByLabelText("From")).toBeDisabled();
    expect(screen.getByLabelText("From")).toHaveValue("@ana");
    await choose("To", "@ana");
    expect(screen.getByLabelText("From")).not.toBeDisabled();
  });

  it("Admin can pick From even when requesting", async () => {
    setup({ viewer: "admin", owns: [] });
    await choose("To", "@finops");
    expect(screen.getByLabelText("From")).not.toBeDisabled();
  });

  it("opens the sheet with To already set from ?request=", () => {
    setup({ initialTo: "@finops" });
    expect(screen.getByLabelText("To")).toHaveValue("@finops");
    expect(screen.getByRole("button", { name: "Request line" })).toBeInTheDocument();
  });
});

describe("NewLineForm: submit", () => {
  it("requests with the reason, topics, answers, bits and ask-first", async () => {
    const { onSubmit } = setup();
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.type(screen.getByLabelText("Why do you need it?"), "  Client X asked.  ");
    fireEvent.change(screen.getByRole("slider", { name: "Bits per week" }), { target: { value: "4" } });
    await userEvent.click(screen.getByRole("switch", { name: "Ask before answering" }));
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(onSubmit).toHaveBeenCalledWith("request", { from: "@ana", to: "@finops", topics: ["budget"], allowedAnswers: ["YES", "NO"], budgetBits: 4, askFirst: true, reason: "Client X asked." });
  });

  it("opens without a reason field in the payload", async () => {
    const { onSubmit } = setup({ viewer: "@finops", owns: ["@finops"] });
    await choose("From", "@ana");
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.click(screen.getByRole("button", { name: "Open line" }));
    expect(onSubmit).toHaveBeenCalledWith("open", { from: "@ana", to: "@finops", topics: ["budget"], allowedAnswers: ["YES", "NO"], budgetBits: 12, askFirst: false });
  });

  it("keeps the sheet and the input, and shows the server's message, when it is rejected", async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(409, "LINE_EXISTS", "x");
    });
    setup({ onSubmit });
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.type(screen.getByLabelText("Why do you need it?"), "because");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That line already exists.");
    expect(screen.getByLabelText("Why do you need it?")).toHaveValue("because");
    expect(screen.getByText("budget")).toBeInTheDocument();
  });

  it("shows a server-side sealed rejection on the Topics field", async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(400, "SEALED_TOPIC", "SEALED_TOPIC");
    });
    setup({ onSubmit, sealed: undefined });
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.type(screen.getByLabelText("Why do you need it?"), "because");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(await screen.findByText(SEALED_MESSAGE)).toBeInTheDocument();
  });
});

describe("NewLineForm: validation", () => {
  it("requires a reason and limits it to 200 characters", async () => {
    const { onSubmit } = setup();
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(screen.getByText("Tell the owner why you need it.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Why do you need it?"), { target: { value: "x".repeat(201) } });
    expect(screen.getByText("At most 200 characters.")).toBeInTheDocument();
    expect(screen.getByText("201/200")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Why do you need it?"), { target: { value: "x".repeat(200) } });
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("rejects a sealed topic with a clear message and does not submit", async () => {
    const { onSubmit } = setup();
    await choose("To", "@finops");
    await addTopic("layoffs plan");
    expect(screen.getByText(SEALED_MESSAGE)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Why do you need it?"), "because");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("applies the target's own sealed terms too", async () => {
    setup();
    await choose("To", "@secops");
    await addTopic("breach");
    expect(screen.getByText(SEALED_MESSAGE)).toBeInTheDocument();
    await choose("To", "@finops");
    expect(screen.queryByText(SEALED_MESSAGE)).not.toBeInTheDocument();
  });

  it("needs a topic", async () => {
    setup();
    await choose("To", "@finops");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(screen.getByText("Add at least one topic.")).toBeInTheDocument();
  });

  it("accepts the presets and Custom, and cleans custom answers into UPPER_SNAKE", async () => {
    const { onSubmit } = setup();
    await choose("To", "@finops");
    await addTopic("budget");
    await userEvent.type(screen.getByLabelText("Why do you need it?"), "because");
    await choose("Allowed answers", "track");
    expect(screen.getByLabelText("Chosen answers")).toHaveTextContent("ON_TRACKAT_RISKLATE");
    await choose("Allowed answers", "custom");
    await userEvent.type(screen.getByLabelText("Custom allowed answers"), "green, needs review");
    expect(screen.getByLabelText("Chosen answers")).toHaveTextContent("GREENNEEDS_REVIEW");
    await userEvent.click(screen.getByRole("button", { name: "Request line" }));
    expect(onSubmit).toHaveBeenCalledWith("request", expect.objectContaining({ allowedAnswers: ["GREEN", "NEEDS_REVIEW"] }));
  });

  it("flags too few, duplicate and badly formed answers", () => {
    const base = { from: "@ana", to: "@finops", topics: ["budget"], answers: ["YES", "NO"], bits: 12, askFirst: false, reason: "r" };
    const v = (answers: string[]) => validateNewLine({ ...base, answers }, { owns: [], sealed: undefined }).errors.answers;
    expect(v(["YES"])).toMatch(/at least two/);
    expect(v(["YES", "YES"])).toMatch(/different/);
    expect(v(["yes", "NO"])).toMatch(/upper case/);
    expect(v(["1ST", "NO"])).toMatch(/upper case/);
    expect(v(Array.from({ length: 17 }, (_, i) => `A${i}`))).toMatch(/At most 16/);
    expect(v(["YES", "NO", "NEEDS_REVIEW"])).toBeUndefined();
  });

  it("normalises custom answers", () => {
    expect(normaliseAnswer(" needs review ")).toBe("NEEDS_REVIEW");
    expect(normaliseAnswer("not-compliant!")).toBe("NOT_COMPLIANT");
  });
});

describe("bits helper", () => {
  it("says ≈ 12 yes/no answers a week at 12 bits with two answers", async () => {
    setup();
    expect(screen.getByTestId("bits-helper")).toHaveTextContent("≈ 12 yes/no answers a week");
  });
  it("uses the cost of the answer set: 3 answers cost 1.585 bits", () => {
    expect(bitsHelper(12, ["A", "B", "C"])).toBe("≈ 7 answers a week");
    expect(bitsHelper(1, ["YES", "NO"])).toBe("≈ 1 yes/no answer a week");
    expect(bitsHelper(12, ["A"])).toBe("");
  });
  it("follows the slider", async () => {
    setup();
    fireEvent.change(screen.getByRole("slider", { name: "Bits per week" }), { target: { value: "5" } });
    expect(screen.getByTestId("bits-helper")).toHaveTextContent("≈ 5 yes/no answers a week");
  });
});

describe("server messages", () => {
  it("maps known codes to plain language", () => {
    expect(serverMessage("SEALED_TOPIC", "x")).toEqual({ field: "topics", text: SEALED_MESSAGE });
    expect(serverMessage("OTHER", "Raw message.")).toEqual({ text: "Raw message." });
  });
});
