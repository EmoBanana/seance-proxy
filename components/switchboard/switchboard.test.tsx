// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { JACKS, fullText, line, result } from "../test-fixtures";
import type { Jack, SettingsView } from "@/lib/types";
import { Board, type BoardProps } from "./board";
import { Directory, answersFrom } from "./directory";
import { PanelToolbar } from "./panel-toolbar";
import { PatchCard, lastCallText } from "./patch-card";
import { RequestBanner } from "./request-banner";
import { RequestsCard } from "./requests-card";

const AGENTS = JACKS.filter((j) => j.answeredBy !== "none");
const noop = async () => {};
const REQ = line({ id: "line-ana-finops", status: "REQUESTED", reason: "Client X asked whether we can fund a tools upgrade.", budgetMillibits: 4000, budgetBits: "4.00", bitsLeft: "4.00", allowedAnswers: ["YES", "NO"] });
const SEALED = { everyone: ["layoff"], byJack: { "@finops": ["audit finding"] } };

describe("RequestsCard", () => {
  const card = (over: Partial<React.ComponentProps<typeof RequestsCard>> = {}) =>
    render(<RequestsCard requests={[REQ]} owns={["@finops"]} jacks={JACKS} sealed={SEALED} onApprove={noop} onDecline={noop} {...over} />);

  it("titles the request and keeps the summary line and the reason", () => {
    card();
    const c = screen.getByTestId("request-card");
    expect(within(c).getByRole("heading", { name: "Ana asks to ring FinOps" })).toBeInTheDocument();
    expect(screen.getByText(fullText("Ana → FinOps · budget · YES/NO · 4 bits a week"))).toBeInTheDocument();
    expect(screen.getByText(/Client X asked/)).toBeInTheDocument();
    expect(within(c).getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(within(c).getByRole("button", { name: "Decline" })).toBeInTheDocument();
    expect(screen.getByText("Only FinOps can open this line. The exchange never patches a cord on its own.")).toBeInTheDocument();
  });

  it("lists what the caller would hear, the budget, the topic and what is never on this jack", () => {
    card();
    expect(screen.getByText("Ana would hear").nextSibling).toHaveTextContent("YES or NO");
    expect(screen.getByText("Budget").nextSibling).toHaveTextContent("4 bits a week, then it hangs up");
    expect(screen.getByText("Topic").nextSibling).toHaveTextContent("budget");
    expect(screen.getByText("Never on this jack").nextSibling).toHaveTextContent("layoff, audit finding");
  });

  it("is the target of the banner, and says so when nobody waits", () => {
    const { container } = card({ requests: [], approvals: [] });
    expect(container.querySelector("#requests")).not.toBeNull();
    expect(screen.getByText("Nobody is waiting at the exchange.")).toBeInTheDocument();
    expect(screen.queryByTestId("request-card")).not.toBeInTheDocument();
  });

  it("shows nothing to decide to a viewer who owns no requested line's target", () => {
    card({ owns: ["@ana"] });
    expect(screen.queryByTestId("request-card")).not.toBeInTheDocument();
    expect(screen.getByText("Nobody is waiting at the exchange.")).toBeInTheDocument();
  });

  it("approves as asked: nothing changed, nothing sent", async () => {
    const onApprove = vi.fn(noop);
    card({ onApprove });
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", {});
  });

  it("sends only what the owner tightened: fewer bits and ask-first on", async () => {
    const onApprove = vi.fn(noop);
    card({ onApprove });
    const slider = screen.getByRole("slider", { name: "Bits per week" });
    expect(slider).toHaveAttribute("max", "4");
    fireEvent.change(slider, { target: { value: "2" } });
    await userEvent.click(screen.getByRole("switch", { name: "Ask before answering" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", { budgetBits: 2, askFirst: true });
  });

  it("cannot drop below two allowed answers", async () => {
    const onApprove = vi.fn(noop);
    card({ requests: [{ ...REQ, allowedAnswers: ["YES", "NO", "NEEDS_REVIEW"] }], onApprove });
    await userEvent.click(screen.getByRole("checkbox", { name: "Allow NEEDS_REVIEW" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onApprove).toHaveBeenCalledWith("line-ana-finops", { allowedAnswers: ["YES", "NO"] });
    await userEvent.click(screen.getByRole("checkbox", { name: "Allow NO" }));
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Keep at least two allowed answers.");
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("keeps ask-first on when the request had it on", () => {
    card({ requests: [{ ...REQ, askFirst: true }] });
    expect(screen.getByRole("switch", { name: "Ask before answering" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Ask before answering" })).toBeChecked();
  });

  it("shows the server's message and keeps the card when approval is rejected", async () => {
    card({ onApprove: async () => { throw new Error("That would loosen the line."); } });
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That would loosen the line.");
    expect(screen.getByTestId("request-card")).toBeInTheDocument();
  });

  it("Decline calls onDecline", async () => {
    const onDecline = vi.fn(noop);
    card({ onDecline });
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(onDecline).toHaveBeenCalledWith("line-ana-finops");
  });

  it("a familiar approval reads 'Ana asks your familiar: “…”' with the draft, Send and Don't answer", async () => {
    const onDecide = vi.fn(noop);
    card({ requests: [], owns: ["@wenn"], approvals: [{ callId: "c1", to: "@wenn", from: "@ana", value: "ON_TRACK" }], calls: [result({ id: "c1", text: "Is the Client X release on track?" })], onDecide });
    const a = screen.getByTestId("approval-card");
    expect(a).toHaveTextContent("Ana asks your familiar: “Is the Client X release on track?”");
    expect(a).toHaveTextContent("ON_TRACK");
    await userEvent.click(within(a).getByRole("button", { name: "Send" }));
    await userEvent.click(within(a).getByRole("button", { name: "Don't answer" }));
    expect(onDecide).toHaveBeenNthCalledWith(1, "c1", true);
    expect(onDecide).toHaveBeenNthCalledWith(2, "c1", false);
  });
});

describe("RequestBanner", () => {
  it("links to #requests with the words from the spec", () => {
    render(<RequestBanner requests={[REQ]} approvals={[]} jacks={JACKS} />);
    const a = screen.getByRole("link");
    expect(a).toHaveAttribute("href", "#requests");
    expect(a).toHaveTextContent("Someone is on the line. Ana asks to ring FinOps and is waiting for an owner.");
    expect(a).toHaveTextContent("Review the request");
  });
  it("is absent when nothing waits", () => {
    const { container } = render(<RequestBanner requests={[]} approvals={[]} jacks={JACKS} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("PatchCard", () => {
  const open = line({ id: "ana-devops", from: "@ana", to: "@devops", status: "OPEN", topics: ["pricing"], allowedAnswers: ["QUOTE_RM3K", "QUOTE_RM6K", "QUOTE_RM12K", "QUOTE_RM25K", "CUSTOM_QUOTE"], budgetMillibits: 24000, budgetBits: "24.00", bitsLeftMillibits: 21670, bitsLeft: "21.67" });
  const props = { jacks: JACKS, owns: ["@devops"], lastCall: undefined, onClose: () => {} };

  it("shows the route, the stamp, the replies on the tag, the bits and the log₂ note", () => {
    render(<PatchCard line={open} {...props} />);
    expect(screen.getByRole("heading", { name: /Ana.*DevOps/ })).toBeInTheDocument();
    expect(screen.getByTestId("patch-stamp")).toHaveTextContent("Live");
    expect(within(screen.getByRole("list", { name: "Allowed replies" })).getAllByRole("listitem").map((i) => i.textContent)).toEqual(["QUOTE_RM3K", "QUOTE_RM6K", "QUOTE_RM12K", "QUOTE_RM25K", "CUSTOM_QUOTE"]);
    expect(screen.getByText("21.67 of 24 bits left")).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Bits left on this line" })).toHaveAttribute("aria-valuenow", "21670");
    expect(screen.getByTestId("cost-note")).toHaveTextContent("Each reply spends log₂ 5 = 2.32 bits, so 9 more replies before it hangs up.");
    expect(screen.getByText("Off. Replies go straight back.")).toBeInTheDocument();
  });

  it("an open line offers Listen on the line, and Close the line to its owner only", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<PatchCard line={open} {...props} onClose={onClose} />);
    expect(screen.getByRole("link", { name: "Listen on the line" })).toHaveAttribute("href", "/calls");
    await userEvent.click(screen.getByRole("button", { name: "Close the line" }));
    expect(onClose).toHaveBeenCalledWith("ana-devops");
    rerender(<PatchCard line={open} {...props} owns={[]} />);
    expect(screen.queryByRole("button", { name: "Close the line" })).not.toBeInTheDocument();
  });

  it("a possessed line says it is quarantined and sends you to the crypt", () => {
    render(<PatchCard line={{ ...open, status: "POSSESSED" }} {...props} />);
    expect(screen.getByTestId("patch-stamp")).toHaveTextContent("Possessed");
    expect(screen.getByTestId("cost-note")).toHaveTextContent("Quarantined. Nothing travels on this line until an owner releases it from the crypt.");
    expect(screen.getByRole("link", { name: "Open the crypt" })).toHaveAttribute("href", "/quarantine");
    expect(screen.queryByRole("link", { name: "Listen on the line" })).not.toBeInTheDocument();
  });

  it("a requested line says it will spend bits once it opens and offers the request", () => {
    render(<PatchCard line={{ ...open, status: "REQUESTED", allowedAnswers: ["YES", "NO"], bitsLeftMillibits: 4000, bitsLeft: "4.00", budgetMillibits: 4000, budgetBits: "4.00" }} {...props} />);
    expect(screen.getByTestId("patch-stamp")).toHaveTextContent("Awaiting owner");
    expect(screen.getByTestId("cost-note")).toHaveTextContent("Each reply will spend log₂ 2 = 1.00 bits, so 4 replies once the line opens.");
    expect(screen.getByRole("link", { name: "Review the request" })).toHaveAttribute("href", "#requests");
  });

  it("shows the latest call on the line on a slip, or says there is none", () => {
    const { rerender } = render(<PatchCard line={open} {...props} />);
    expect(screen.getByText("No calls on this line yet.")).toBeInTheDocument();
    rerender(<PatchCard line={open} {...props} lastCall={result({ text: "What should we quote?", value: "QUOTE_RM12K" })} />);
    expect(screen.getByText("“What should we quote?” → QUOTE_RM12K")).toBeInTheDocument();
    expect(lastCallText(result({ decision: "REFUSED_FLOOR", value: undefined, text: "x" }))).toBe("“x” → Refused · floor");
  });
});

describe("Board", () => {
  const lines = [
    line({ id: "ana-devops", from: "@ana", to: "@devops", status: "OPEN" }),
    line({ id: "ana-finops", from: "@ana", to: "@finops", status: "REQUESTED" }),
    line({ id: "ben-finops", from: "@ben", to: "@finops", status: "POSSESSED" }),
    line({ id: "wenn-secops", from: "@wenn", to: "@secops", status: "DEAD" }),
  ];
  const props = (over: Partial<BoardProps> = {}): BoardProps => ({
    title: "The Midnight Exchange · Board No. 1", agents: AGENTS, jacks: JACKS, lines, approvals: [], ringing: new Set(), activity: new Map(), selectedId: "ana-devops",
    onSelect: () => {}, focus: null, onFocus: () => {}, onWhitelist: () => {}, onList: () => {}, ...over,
  });

  it("has the cabinet plate and a legend with live counts", () => {
    render(<Board {...props()} />);
    expect(screen.getByRole("heading", { name: "The Midnight Exchange · Board No. 1" })).toBeInTheDocument();
    const legend = within(screen.getByRole("list", { name: "Cord legend" })).getAllByRole("listitem").map((l) => l.textContent);
    expect(legend).toEqual(["Live · 1", "Waiting for its owner · 1", "Possessed · 1", "Dead · 1"]);
  });

  it("draws a nameplate per agent with its lamp, plus spare plates to plug in and to whitelist", async () => {
    const onWhitelist = vi.fn();
    render(<Board {...props({ onWhitelist })} />);
    expect(screen.getByRole("button", { name: /^FinOps, Vault, 2 lines\./ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Wenn, Familiar · asks first/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plug in an agent" })).toHaveAttribute("href", "/agents/new");
    await userEvent.click(screen.getByRole("button", { name: "Whitelist a caller" }));
    expect(onWhitelist).toHaveBeenCalled();
  });

  it("puts a tag on each cord, named for screen readers, and selecting one reports the line", async () => {
    const onSelect = vi.fn();
    render(<Board {...props({ onSelect })} />);
    const tag = screen.getByRole("button", { name: "Ana to DevOps line, live. Show its patch card." });
    expect(tag).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Ana to FinOps line, waiting for its owner. Show its patch card." })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Ben to FinOps line, possessed. Show its patch card." })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ben to FinOps line, possessed. Show its patch card." }));
    expect(onSelect).toHaveBeenCalledWith("ben-finops");
  });

  it("styles cords by status, and does not draw a closed line", () => {
    render(<Board {...props({ lines: [...lines, line({ id: "x", from: "@ben", to: "@devops", status: "CLOSED" })] })} />);
    expect(screen.getAllByTestId("cord").map((c) => c.getAttribute("data-status")).sort()).toEqual(["DEAD", "OPEN", "POSSESSED", "REQUESTED"]);
    expect(screen.queryByRole("button", { name: /Ben to DevOps/ })).not.toBeInTheDocument();
  });

  it("clicking a nameplate focuses that jack, clicking again or pressing Esc clears it", async () => {
    const onFocus = vi.fn();
    const { rerender } = render(<Board {...props({ onFocus })} />);
    await userEvent.click(screen.getByRole("button", { name: /^FinOps,/ }));
    expect(onFocus).toHaveBeenLastCalledWith("@finops");
    rerender(<Board {...props({ onFocus, focus: "@finops" })} />);
    expect(screen.getByRole("button", { name: /^FinOps,.*Show every cord\./ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /^FinOps,/ }));
    expect(onFocus).toHaveBeenLastCalledWith(null);
    onFocus.mockClear();
    screen.getByRole("button", { name: /^FinOps,/ }).focus();
    await userEvent.keyboard("{Escape}");
    expect(onFocus).toHaveBeenCalledWith(null);
  });

  it("with a focus, the jack's cords are full and the others fall to 20% with no tag", () => {
    render(<Board {...props({ focus: "@finops" })} />);
    const op = Object.fromEntries(screen.getAllByTestId("cord").map((c) => [c.getAttribute("data-line"), c.getAttribute("data-opacity")]));
    expect(op).toEqual({ "ana-devops": "0.2", "ana-finops": "1", "ben-finops": "1", "wenn-secops": "0.2" });
    expect(screen.queryByRole("button", { name: /^Ana to DevOps/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ana to FinOps/ })).toBeInTheDocument();
  });

  it("dims callers that have no cord to the focused jack to 55%", () => {
    render(<Board {...props({ focus: "@finops" })} />);
    const caller = (id: string) => screen.getAllByTestId("caller").find((c) => c.getAttribute("data-caller") === id)!;
    expect((caller("@ana").querySelector("span:nth-child(2)") as HTMLElement).style.opacity).toBe("1");
    expect((caller("@wenn").querySelector("span:nth-child(2)") as HTMLElement).style.opacity).toBe("0.55");
  });

  it("folds callers beyond five into one '+N more' jack that opens the list", async () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map((c, i) => line({ id: `l${i}`, from: `@${c}`, to: "@finops", status: "OPEN", approvedAt: 100 - i }));
    const onList = vi.fn();
    render(<Board {...props({ lines: many, jacks: [...JACKS, ...many.map((l) => ({ id: l.from, name: l.from.slice(1).toUpperCase(), kind: "person", answeredBy: "none", tags: [] }) as Jack)], onList })} />);
    expect(screen.getAllByTestId("caller")).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "2 more callers. Open the list." }));
    expect(onList).toHaveBeenCalled();
  });

  it("a ringing call makes its jack's lamp flicker fast", () => {
    render(<Board {...props({ ringing: new Set(["@finops"]) })} />);
    const lamp = (name: RegExp) => screen.getByRole("button", { name }).querySelector("span[aria-hidden]")!;
    expect(lamp(/^FinOps,/)).toHaveClass("sp-flicker-fast");
    expect(lamp(/^DevOps,/)).not.toHaveClass("sp-flicker-fast");
  });

  it("every nameplate, tag and spare plate can be reached with Tab", () => {
    render(<Board {...props()} />);
    for (const el of [...screen.getAllByRole("button"), ...screen.getAllByRole("link")]) expect(el).not.toHaveAttribute("tabindex", "-1");
  });
});

describe("PanelToolbar", () => {
  const panels = [{ key: "eng", name: "Engineering", agents: AGENTS.slice(0, 3) }, { key: "fam", name: "Familiars", agents: AGENTS.slice(3) }];
  const tb = (over: Partial<React.ComponentProps<typeof PanelToolbar>> = {}) =>
    render(<PanelToolbar tabs={[{ panel: panels[0]!, lamp: "possessed" }, { panel: panels[1]!, lamp: "live" }]} active="eng" onPick={() => {}} query="" onQuery={() => {}} view="board" onView={() => {}} {...over} />);

  it("has a tablist of panels with their jack counts", async () => {
    const onPick = vi.fn();
    tb({ onPick });
    const tabs = within(screen.getByRole("tablist", { name: "Board panels" })).getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(tabs[0]).toHaveTextContent("Engineering3 jacks");
    await userEvent.click(tabs[1]!);
    expect(onPick).toHaveBeenCalledWith("fam");
  });
  it("searches with Ring for… and toggles Board and List", async () => {
    const onQuery = vi.fn();
    const onView = vi.fn();
    tb({ onQuery, onView });
    await userEvent.type(screen.getByPlaceholderText("Ring for…"), "f");
    expect(onQuery).toHaveBeenCalledWith("f");
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "List" }));
    expect(onView).toHaveBeenCalledWith("list");
  });
});

describe("Directory", () => {
  const settings = {
    mode: "sandbox", editable: false, accessRequestUrl: null, accessRequestSource: null, slackUsers: {},
    sealed: { everyone: ["layoff", "salary"], byJack: { "@finops": ["audit finding"] }, editable: false },
    vaults: [{ jack: "@finops", state: "ok", label: "ok", counts: { modelFiles: 2, codeOnlyFiles: 1, secrets: 4, questions: 2 } }],
  } as unknown as SettingsView;
  const lines = [line({ id: "a", status: "OPEN" }), line({ id: "b", from: "@ben", status: "POSSESSED" })];
  const dir = (over: Partial<React.ComponentProps<typeof Directory>> = {}) =>
    render(<Directory agents={AGENTS} jacks={JACKS} lines={lines} approvals={[]} owns={["@finops"]} settings={settings} onOpen={() => {}} onClose={() => {}} onRelease={() => {}} onPatch={() => {}} {...over} />);

  it("has a header row per jack with Answers from, Sealed here and Patch a caller", async () => {
    const onPatch = vi.fn();
    dir({ onPatch });
    const fin = screen.getAllByTestId("directory-jack").find((d) => d.getAttribute("data-jack") === "@finops")!;
    expect(within(fin).getByRole("heading", { name: "FinOps" })).toBeInTheDocument();
    expect(fin).toHaveTextContent("2 files the model reads · 1 code-only file · 4 secrets");
    expect(fin).toHaveTextContent("audit finding");
    expect(within(fin).getAllByTestId("line-row")).toHaveLength(2);
    await userEvent.click(within(fin).getByRole("button", { name: /Patch a caller/ }));
    expect(onPatch).toHaveBeenCalledWith("@finops");
  });

  it("says House list only where nothing more is sealed, and 'No callers' where a jack has no lines", () => {
    dir();
    const dev = screen.getAllByTestId("directory-jack").find((d) => d.getAttribute("data-jack") === "@devops")!;
    expect(dev).toHaveTextContent("House list only");
    expect(dev).toHaveTextContent("No callers are whitelisted on DevOps yet.");
  });

  it("ends with the house-list note and a link to edit it", () => {
    dir();
    expect(screen.getByText("“Can neither confirm nor deny.”")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit the house list" })).toHaveAttribute("href", "/settings");
  });

  it("describes a familiar by who approves", () => {
    expect(answersFrom({ answeredBy: "familiar", name: "Wenn" }, undefined)).toBe("Séance Familiar drafts the reply. Wenn approves each one.");
    expect(answersFrom({ answeredBy: "vault", name: "X" }, { jack: "@x", state: "none", label: "" })).toBe("No vault policy: reading every file");
  });
});
