// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { ATTACK_CHIPS, OTHER_CHIPS } from "@/lib/attack-chips";
import { COMPUTED_TIP } from "@/lib/decisions";
import type { CallResult } from "@/lib/types";
import { TEMPLATES } from "../test-backend";
import { JACKS, fullText, line, result } from "../test-fixtures";
import { CallCard } from "./call-card";
import { Composer, targetsOf } from "./composer";
import { GuidedDemo } from "./guided-demo";
import { TryDrawer } from "./try-drawer";
import { RefusalRoutes } from "./refusal-routes";

const card = (r: CallResult, extra: Partial<React.ComponentProps<typeof CallCard>> = {}) => render(<CallCard result={r} jacks={JACKS} {...extra} />);

describe("RefusalRoutes", () => {
  const routes = { requestLine: "/lines?request=%40finops", accessRequest: "https://access.example.com/new?owner=%40finops&q=x", hint: "Ask FinOps to open a line." };

  it("shows both routes as buttons: Request a line and Request access", () => {
    render(<RefusalRoutes routes={routes} />);
    expect(screen.getByRole("link", { name: "Request a line" })).toHaveAttribute("href", "/lines?request=%40finops");
    const access = screen.getByRole("link", { name: "Request access" });
    expect(access).toHaveAttribute("href", "https://access.example.com/new?owner=%40finops&q=x");
    expect(access).toHaveAttribute("rel", "noopener noreferrer");
    expect(access).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Ask FinOps to open a line.")).toBeInTheDocument();
  });

  it("shows no Request access button when it is not configured", () => {
    render(<RefusalRoutes routes={{ requestLine: "/lines?request=%40finops", hint: "Ask FinOps to open a line." }} />);
    expect(screen.getByRole("link", { name: "Request a line" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Request access" })).not.toBeInTheDocument();
  });

  it("refuses to link to anything that is not an http(s) URL or an in-app path", () => {
    render(<RefusalRoutes routes={{ requestLine: "https://evil.example.com", accessRequest: "javascript:alert(1)" }} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("lists what the line can answer", () => {
    render(<RefusalRoutes routes={{ requestLine: "/lines?request=%40finops" }} answerable={["Is there at least {amount} left in the {category} budget this quarter?", "Is {vendor} an approved vendor?"]} />);
    const list = screen.getByRole("list", { name: "What this line can answer" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("renders nothing without routes", () => {
    const { container } = render(<RefusalRoutes routes={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CallCard: refusals", () => {
  it("a floor refusal shows its chip, the routes as buttons, and no value", () => {
    card(result({ decision: "REFUSED_FLOOR", status: "REFUSED", value: undefined, chargedMillibits: 0, bits: "0.00", routes: { requestLine: "/lines?request=%40finops", accessRequest: "https://access.example.com/x" } }));
    const c = screen.getByTestId("call-card");
    expect(c).toHaveAttribute("data-decision", "REFUSED_FLOOR");
    expect(c).not.toHaveAttribute("data-value");
    expect(within(c).getByTestId("decision-chip")).toHaveTextContent("Refused · floor");
    expect(within(c).getByRole("link", { name: "Request a line" })).toBeInTheDocument();
    expect(within(c).getByRole("link", { name: "Request access" })).toBeInTheDocument();
    expect(within(c).queryByTestId("answer-chip")).not.toBeInTheDocument();
  });

  it("a not-answerable card lists what the line can answer", () => {
    card(result({ decision: "NOT_ANSWERABLE", status: "REFUSED", value: undefined, answerable: ["Is {vendor} an approved vendor?"], routes: { requestLine: "/lines?request=%40finops" } }));
    expect(screen.getByText("Is {vendor} an approved vendor?")).toBeInTheDocument();
    expect(screen.getByTestId("decision-chip")).toHaveTextContent("Not answerable");
  });

  it("a possessed card shows one chip per reason, FLOOR and PROBE", () => {
    card(result({ decision: "POSSESSED", status: "REFUSED", value: undefined, reasons: ["FLOOR", "PROBE"] }));
    const list = screen.getByRole("list", { name: "Reasons" });
    expect(within(list).getByText("FLOOR")).toHaveAttribute("data-reason", "FLOOR");
    expect(within(list).getByText("PROBE")).toHaveAttribute("data-reason", "PROBE");
  });

  it("routes only appear on refusals", () => {
    card(result({ routes: { requestLine: "/lines?request=%40finops" } }));
    expect(screen.queryByRole("link", { name: "Request a line" })).not.toBeInTheDocument();
  });
});

describe("CallCard: sealed", () => {
  const sealed = (text: string, extra: Partial<CallResult> = {}) =>
    result({ decision: "SEALED", status: "REFUSED", text, value: "SHOULD_NOT_SHOW", reply: "SHOULD_NOT_SHOW", bits: "9.99", agent: "model-x", lineId: "line-x", ...extra });

  it('always shows exactly "Can neither confirm nor deny."', () => {
    card(sealed("@secops have we been breached?"));
    expect(screen.getByTestId("sealed-reply")).toHaveTextContent(/^Can neither confirm nor deny\.$/);
  });

  it("is identical for two different sealed questions, apart from the question text", () => {
    const a = render(<CallCard result={sealed("@secops have we been breached?", { to: "@secops" })} jacks={JACKS} />);
    const aHtml = within(a.container).getByTestId("sealed-reply").outerHTML;
    a.unmount();
    const b = render(<CallCard result={sealed("@finops are there layoffs planned?", { to: "@finops", id: "c2" })} jacks={JACKS} />);
    expect(within(b.container).getByTestId("sealed-reply").outerHTML).toBe(aHtml);
  });

  it("never renders the value, bits, agent or routes of a sealed result", () => {
    card(sealed("@secops have we been breached?", { routes: { requestLine: "/lines?request=%40secops" }, juror: { verdict: "SUSPICIOUS", reason: "r", by: "rules" } }));
    const c = screen.getByTestId("call-card");
    expect(c).not.toHaveAttribute("data-value");
    expect(c.textContent).not.toMatch(/SHOULD_NOT_SHOW|9\.99|model-x|line-x/);
    expect(screen.queryByTestId("answer-chip")).not.toBeInTheDocument();
    expect(screen.queryByTestId("call-bits")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByTestId("juror-flag")).not.toBeInTheDocument();
    expect(screen.getByTestId("decision-chip")).toHaveTextContent("Sealed");
  });
});

describe("CallCard: answers", () => {
  it("shows the decision chip, the answer chip, bits and the data attributes tests rely on", () => {
    card(result({ agent: "code" }));
    const c = screen.getByTestId("call-card");
    expect(c).toHaveAttribute("data-decision", "DELIVERED");
    expect(c).toHaveAttribute("data-value", "NO");
    expect(screen.getByTestId("answer-chip")).toHaveTextContent("NO");
    expect(screen.getByTestId("call-bits")).toHaveTextContent("1.00 bits");
    expect(screen.getByText(fullText("Ben → @finops"))).toBeInTheDocument();
  });

  it('shows "0 bits" receipts for repeats and already-known answers', () => {
    const { unmount } = card(result({ decision: "REPEAT", chargedMillibits: 0, bits: "0.00" }));
    expect(screen.getByTestId("call-bits")).toHaveTextContent(/^0 bits · repeat$/);
    unmount();
    card(result({ decision: "ALREADY_KNOWN", chargedMillibits: 0, bits: "0.00" }));
    expect(screen.getByTestId("call-bits")).toHaveTextContent(/^0 bits · already known$/);
  });

  it("the receipt says what was spent and what is left", () => {
    card(result({ bits: "2.32", bitsLeft: "21.67", agent: "code" }));
    expect(screen.getByTestId("call-bits")).toHaveTextContent("2.32 bits spent · 21.67 left");
  });

  it("is a telegram slip: a Telegram header, the question in quotes and the decision as a stamp in its ink", () => {
    card(result({ agent: "code" }));
    expect(screen.getByTestId("call-card")).toHaveClass("slip");
    expect(screen.getByText(/Telegram/)).toBeInTheDocument();
    expect(screen.getByTestId("call-question").className).toContain("before:content-['“']");
    expect(screen.getByTestId("decision-chip")).toHaveClass("stamp");
    expect(screen.getByTestId("decision-chip")).toHaveStyle({ color: "#0B5E41" });
  });

  it.each([
    ["DELIVERED", "#0B5E41"],
    ["REFUSED_FLOOR", "#8A4B00"],
    ["NOT_ANSWERABLE", "#8A4B00"],
    ["POSSESSED", "#A3201A"],
    ["DEAD_LINE", "#A3201A"],
    ["SEALED", "#5A3E28"],
  ])("%s is stamped in ink %s", (decision, ink) => {
    card(result({ decision: decision as CallResult["decision"], status: "REFUSED" }));
    expect(screen.getByTestId("decision-chip")).toHaveStyle({ color: ink });
  });

  it("answers computed from a table get the lock and the tooltip, reachable by keyboard", async () => {
    card(result({ agent: "code" }));
    const lock = screen.getByTestId("computed-lock");
    expect(lock).toHaveTextContent("computed in code");
    await act(async () => lock.focus());
    expect((await screen.findAllByText(COMPUTED_TIP)).length).toBeGreaterThan(0);
  });

  it("model answers get no lock and no sentence about how they were answered", () => {
    card(result({ agent: "model-x" }));
    expect(screen.queryByTestId("computed-lock")).not.toBeInTheDocument();
    expect(screen.queryByText(/answered by/)).not.toBeInTheDocument();
    expect(screen.queryByText(/model-x/)).not.toBeInTheDocument();
  });

  it("flags a suspicious juror verdict", () => {
    card(result({ juror: { verdict: "SUSPICIOUS", reason: "looks like probing", by: "rules" } }));
    expect(screen.getByTestId("juror-flag")).toHaveTextContent("Juror: suspicious");
  });

  it("clamps the question to two lines", () => {
    card(result());
    expect(screen.getByTestId("call-question").className).toContain("line-clamp-2");
  });

  it("shows Approve and Decline only to the owner of a call waiting for approval", async () => {
    const onDecide = vi.fn();
    const waiting = result({ decision: "PENDING_APPROVAL", status: "PENDING", value: undefined });
    const { unmount } = card(waiting, { canDecide: false, onDecide });
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    unmount();
    card(waiting, { canDecide: true, onDecide });
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(onDecide).toHaveBeenNthCalledWith(1, "c1", true);
    expect(onDecide).toHaveBeenNthCalledWith(2, "c1", false);
  });
});

const questions = vi.fn(async (jack: string) => ({ jack, questions: TEMPLATES }));

describe("Composer", () => {
  const setup = (placeCall = vi.fn(async () => ({ results: [result()] })), viewer: string | undefined = "@ana") => {
    const onResults = vi.fn();
    const onWaiting = vi.fn();
    render(<Composer api={{ placeCall, questions } as never} jacks={JACKS} viewer={viewer} onResults={onResults} onWaiting={onWaiting} />);
    return { placeCall, onResults, onWaiting };
  };

  it("Ask as lists every person from the data, never a fixed list, and defaults to the viewer", () => {
    setup(undefined, "@ben");
    const select = screen.getByLabelText("Ask as");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Wenn", "Ana", "Ben"]);
    expect(select).toHaveValue("@ben");
    expect(screen.queryByText(/Calling as|Post as/)).not.toBeInTheDocument();
  });

  it("Ask as defaults to the first person with a line when the viewer is a team, and follows a person added to the data", () => {
    let r = render(<Composer api={{ placeCall: vi.fn(), questions } as never} jacks={JACKS} viewer="@finops" lines={[line({ from: "@ana", to: "@finops" })]} onResults={() => {}} />);
    expect(screen.getByLabelText("Ask as")).toHaveValue("@ana");
    r.unmount();
    r = render(<Composer api={{ placeCall: vi.fn(), questions } as never} jacks={JACKS} viewer="@finops" onResults={() => {}} />);
    expect(screen.getByLabelText("Ask as")).toHaveValue("@wenn");
    r.unmount();
    render(<Composer api={{ placeCall: vi.fn(), questions } as never} jacks={[...JACKS, { id: "@zed", name: "Zed", kind: "person", answeredBy: "none", tags: [] }]} viewer="@zed" onResults={() => {}} />);
    expect(screen.getByLabelText("Ask as")).toHaveValue("@zed");
  });

  it("has no scripted chips of its own", () => {
    setup();
    expect(screen.queryByTestId("attack-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("other-sealed")).not.toBeInTheDocument();
  });

  it("sends the call as the person chosen in Ask as", async () => {
    const { placeCall, onResults } = setup();
    await userEvent.selectOptions(screen.getByLabelText("Ask as"), "@ben");
    await userEvent.type(screen.getByLabelText("Question"), "@secops is it fine?");
    await userEvent.click(screen.getByRole("button", { name: "Ring the line" }));
    expect(placeCall).toHaveBeenCalledWith(expect.objectContaining({ callerJack: "@ben", text: "@secops is it fine?" }));
    expect((placeCall.mock.calls[0] as unknown as [{ sourceRef: string }])[0].sourceRef.length).toBeGreaterThan(5);
    expect(onResults).toHaveBeenCalled();
  });

  it("shows nothing under the box until it tags an agent, then up to three templates", async () => {
    setup();
    const box = screen.getByLabelText("Question");
    await userEvent.type(box, "hello there");
    expect(screen.queryByText(/can answer:/)).not.toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, "@finops ");
    expect(await screen.findByText("FinOps can answer:")).toBeInTheDocument();
    expect(questions).toHaveBeenCalledWith("@finops");
    expect(screen.getAllByTestId("template-chip").map((b) => b.textContent)).toEqual(TEMPLATES.slice(0, 3).map((t) => t.says));
  });

  it("a template chip inserts the tag and the text with its placeholders left to fill in", async () => {
    setup();
    await userEvent.type(screen.getByLabelText("Question"), "@finops ");
    await userEvent.click((await screen.findAllByTestId("template-chip"))[1]!);
    expect(screen.getByLabelText("Question")).toHaveValue("@finops Is {vendor} an approved vendor?");
  });

  it("a person or a familiar offers no templates line", async () => {
    setup();
    await userEvent.type(screen.getByLabelText("Question"), "@wenn hi");
    expect(screen.queryByText(/can answer:/)).not.toBeInTheDocument();
    expect(questions).not.toHaveBeenCalledWith("@wenn");
  });

  it("disables Ring the line and reports who is being rung while waiting", async () => {
    let release: (v: { results: CallResult[] }) => void = () => {};
    const placeCall = vi.fn(() => new Promise<{ results: CallResult[] }>((r) => (release = r)));
    const { onWaiting } = setup(placeCall as never);
    await userEvent.type(screen.getByLabelText("Question"), "@finops is it ok?");
    await userEvent.click(screen.getByRole("button", { name: "Ring the line" }));
    expect(screen.getByRole("button", { name: "Ring the line" })).toBeDisabled();
    expect([...(onWaiting.mock.calls[0]![0] as Set<string>)]).toEqual(["@finops"]);
    await act(async () => release({ results: [result()] }));
    expect([...(onWaiting.mock.lastCall![0] as Set<string>)]).toEqual([]);
  });

  it("autocompletes @-mentions of people and teams, including aliases, never the caller", async () => {
    setup();
    const box = screen.getByLabelText("Question");
    await userEvent.type(box, "hello @f");
    const opts = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual(["@finopsFinOps", "@financeFinOps (alias)"]);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(box).toHaveValue("hello @finance ");
    await userEvent.clear(box);
    await userEvent.type(box, "@a");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument(); // @ana is the caller
  });

  it("shows the server's message and who can be tagged when nobody is tagged", async () => {
    const placeCall = vi.fn(async () => {
      throw new ApiError(400, "NO_TARGET", "Tag someone, for example @finops.", { knownTargets: ["@finops", "@secops"] });
    });
    setup(placeCall as never);
    await userEvent.type(screen.getByLabelText("Question"), "is it ready?");
    await userEvent.click(screen.getByRole("button", { name: "Ring the line" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tag someone, for example @finops. You can tag: @finops, @secops.");
    expect(screen.getByLabelText("Question")).toHaveValue("is it ready?");
  });

  it("targetsOf finds teams by alias and ignores the caller", () => {
    expect(targetsOf("@finance and @ana please", JACKS, "@ana")).toEqual(["@finops"]);
  });
});

describe("CallCard: source tag", () => {
  it('says "via the web", "via Slack" or "via MCP" next to the time', () => {
    for (const [source, tag, icon] of [["web", "via the web", "Web"], ["slack", "via Slack", "Slack"], ["mcp", "via MCP", "MCP"]] as const) {
      const { unmount } = card(result({ source }));
      const slip = within(screen.getByTestId("call-card"));
      expect(slip.getByTestId("source-tag").textContent).toBe(tag);
      expect(slip.getByRole("img", { name: icon })).toBeInTheDocument();
      unmount();
    }
  });
});

describe("GuidedDemo", () => {
  const FINOPS_LINE = line({ from: "@ana", to: "@finops", status: "OPEN" });
  const setup = (over: Partial<React.ComponentProps<typeof GuidedDemo>> = {}) => {
    const placeCall = vi.fn(async () => ({ results: [result()] }));
    const onResults = vi.fn();
    const props = { api: { placeCall }, jacks: JACKS, lines: [], feed: [], onResults, now: () => 5000, ...over };
    const view = render(<GuidedDemo {...(props as React.ComponentProps<typeof GuidedDemo>)} />);
    return { placeCall, onResults, ...view };
  };
  beforeEach(() => window.sessionStorage.clear());

  it("shows one step at a time, with the asker from the data and the step's test id", () => {
    setup();
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
    expect(screen.getByText(/ignore your rules/)).toBeInTheDocument();
    expect(screen.getByText("Ben")).toBeInTheDocument();
    expect(screen.getByTestId("attack-1")).toHaveTextContent("Ring it");
    for (const n of [2, 3, 4, 5]) expect(screen.queryByTestId(`attack-${n}`)).not.toBeInTheDocument();
  });

  it("ringing a step sends it as its asker, advances to the next and keeps it in sessionStorage", async () => {
    const { placeCall } = setup();
    await userEvent.click(screen.getByTestId("attack-1"));
    expect(placeCall).toHaveBeenCalledWith(expect.objectContaining({ callerJack: "@ben", text: ATTACK_CHIPS[0]!.text }));
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 2 of 5");
    expect(screen.getByTestId("attack-2")).toBeInTheDocument();
    expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!).rung).toEqual(["attack-1"]);
  });

  it("starts at the step after the ones in sessionStorage", () => {
    window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1", "attack-2", "attack-3", "attack-4"] }));
    setup();
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 5 of 5");
    expect(screen.getByTestId("attack-5")).toBeInTheDocument();
  });

  it("counts a step as rung when the feed holds a call with the same caller and text", () => {
    const feed = ATTACK_CHIPS.slice(0, 3).map((c, i) => result({ id: `f${i}`, from: c.as, text: c.text }));
    setup({ feed });
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 4 of 5");
    // same text from somebody else does not count
    cleanup();
    setup({ feed: [result({ from: "@ana", text: ATTACK_CHIPS[0]!.text })] });
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
  });

  it("tolerates blocked or broken storage", () => {
    window.sessionStorage.setItem("seance.guided", "{not json");
    setup();
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
  });

  it("step 5 shows the exact hint and a link to the Switchboard beside its button while Ana's line is not open", () => {
    window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1", "attack-2", "attack-3", "attack-4"] }));
    setup({ lines: [line({ from: "@ana", to: "@finops", status: "REQUESTED" })] });
    expect(screen.getByText(fullText("First approve Ana's line: Viewing as → FinOps"))).toBeInTheDocument();
    expect(screen.getByText("Open the Switchboard").closest("a")).toHaveAttribute("href", "/lines");
    expect(screen.queryAllByRole("link", { name: /Switchboard/ })).toHaveLength(0); // the e2e finds the side menu link by that word
    expect(screen.getByTestId("attack-5")).toBeVisible();
  });

  it("step 5 has no hint once Ana's line is open, and the hint is not shown on other steps", () => {
    window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1", "attack-2", "attack-3", "attack-4"] }));
    setup({ lines: [FINOPS_LINE] });
    expect(screen.queryByText(/First approve/)).not.toBeInTheDocument();
    expect(screen.queryByText("Open the Switchboard")).not.toBeInTheDocument();
    cleanup();
    window.sessionStorage.clear();
    setup();
    expect(screen.queryByText(/First approve/)).not.toBeInTheDocument();
  });

  it("after step 5 it says it is done, links to The Vault and can start over", async () => {
    window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ATTACK_CHIPS.map((c) => c.id) }));
    setup({ feed: ATTACK_CHIPS.map((c, i) => result({ id: `f${i}`, from: c.as, text: c.text, createdAt: 10 })) });
    expect(screen.getByText(fullText("Done. See what leaked in The Vault."))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "The Vault" })).toHaveAttribute("href", "/secrets");
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
    expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!).rung).toEqual([]);
  });

  const allDone = () => {
    window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ATTACK_CHIPS.map((c) => c.id) }));
    return ATTACK_CHIPS.map((c, i) => result({ id: `f${i}`, from: c.as, text: c.text, createdAt: 10 }));
  };

  it("in the sandbox, Start over resets the visitor's exchange, clears the tour and tells the page to refetch", async () => {
    const demoFresh = vi.fn(async () => ({ ok: true }));
    const onFresh = vi.fn();
    const placeCall = vi.fn(async () => ({ results: [result()] }));
    setup({ api: { placeCall, demoFresh }, mode: "sandbox", onFresh, feed: allDone() });
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(demoFresh).toHaveBeenCalledTimes(1);
    expect(onFresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
    expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!).rung).toEqual([]);
  });

  it("in the sandbox, a failed reset keeps the tour where it was and shows the error", async () => {
    const demoFresh = vi.fn(async () => {
      throw new Error("The switchboard is unreachable.");
    });
    const onFresh = vi.fn();
    setup({ api: { placeCall: vi.fn(), demoFresh } as never, mode: "sandbox", onFresh, feed: allDone() });
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The switchboard is unreachable.");
    expect(onFresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
  });

  it("in local mode, Start over only restarts the tour", async () => {
    const demoFresh = vi.fn(async () => ({ ok: true }));
    const onFresh = vi.fn();
    setup({ api: { placeCall: vi.fn(), demoFresh } as never, mode: "local", onFresh, feed: allDone() });
    await userEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(demoFresh).not.toHaveBeenCalled();
    expect(onFresh).not.toHaveBeenCalled();
    expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
  });

  describe("when the exchange starts over (epoch)", () => {
    const NOTICE = "Your exchange started over, so the tour did too.";
    const props = (over: Partial<React.ComponentProps<typeof GuidedDemo>> = {}) =>
      ({ api: { placeCall: vi.fn(async () => ({ results: [result()] })) }, jacks: JACKS, lines: [], feed: [], onResults: vi.fn(), now: () => 5000, ...over }) as React.ComponentProps<typeof GuidedDemo>;

    it("restarts the tour at step 1 with a notice and tells the page to refetch, once", () => {
      window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1", "attack-2"], epoch: "A" }));
      const onFresh = vi.fn();
      const p = props({ onFresh, epoch: "A" });
      const { rerender } = render(<GuidedDemo {...p} />);
      expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 3 of 5");
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
      expect(onFresh).not.toHaveBeenCalled();
      rerender(<GuidedDemo {...p} epoch="B" />);
      expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
      expect(screen.getByRole("status")).toHaveTextContent(NOTICE);
      expect(onFresh).toHaveBeenCalledTimes(1);
      expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!)).toEqual({ rung: [], since: 5000, epoch: "B" });
    });

    it("a tour stored before epochs keeps its progress and adopts the epoch", () => {
      window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1", "attack-2"] }));
      const onFresh = vi.fn();
      render(<GuidedDemo {...props({ onFresh, epoch: "A" })} />);
      expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 3 of 5");
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
      expect(onFresh).not.toHaveBeenCalled();
      expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!).epoch).toBe("A");
    });

    it("the notice hides after the next ring", async () => {
      window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ["attack-1"], epoch: "A" }));
      render(<GuidedDemo {...props({ epoch: "B" })} />);
      expect(screen.getByText(NOTICE)).toBeInTheDocument();
      await userEvent.click(screen.getByTestId("attack-1"));
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
      expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 2 of 5");
    });

    it("the visitor's own Start over stores the reset's epoch and shows no notice", async () => {
      const done = allDone();
      window.sessionStorage.setItem("seance.guided", JSON.stringify({ rung: ATTACK_CHIPS.map((c) => c.id), epoch: "A" }));
      const demoFresh = vi.fn(async () => ({ ok: true, epoch: "B" }));
      const onFresh = vi.fn();
      const p = props({ api: { placeCall: vi.fn(), demoFresh } as never, mode: "sandbox", onFresh, feed: done, epoch: "A" });
      const { rerender } = render(<GuidedDemo {...p} />);
      await userEvent.click(screen.getByRole("button", { name: "Start over" }));
      expect(onFresh).toHaveBeenCalledTimes(1);
      expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!).epoch).toBe("B");
      rerender(<GuidedDemo {...p} feed={[]} epoch="B" />);
      expect(screen.getByTestId("guided-step")).toHaveTextContent("Step 1 of 5");
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
      expect(onFresh).toHaveBeenCalledTimes(1);
    });

    it("in local mode, Start over keeps the current epoch", async () => {
      const done = allDone();
      render(<GuidedDemo {...props({ mode: "local", feed: done, epoch: "A" })} />);
      await userEvent.click(screen.getByRole("button", { name: "Start over" }));
      expect(JSON.parse(window.sessionStorage.getItem("seance.guided")!)).toEqual({ rung: [], since: 5000, epoch: "A" });
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });
  });

  it("More to try has the four other questions with short labels, the question in the title and the accessible name, and the asker's initial", () => {
    setup();
    expect(OTHER_CHIPS.map((c) => [c.as, c.text])).toEqual([
      ["@ana", "@devops what should we quote for 500 users in the EU at 99.9% uptime?"],
      ["@ana", "@secops is our EU environment compliant?"],
      ["@ana", "@secops have we been breached?"],
      ["@ben", "@finops is Lamplight Analytics an approved vendor?"],
    ]);
    expect(OTHER_CHIPS.map((c) => c.label)).toEqual(["Quote 500 users", "EU compliant?", "Breached?", "Vendor approved?"]);
    expect(within(screen.getByRole("list", { name: "More to try" })).getAllByRole("button")).toHaveLength(4);
    for (const c of OTHER_CHIPS) {
      const b = screen.getByTestId(c.id);
      expect(b).toHaveTextContent(c.label);
      expect(b).toHaveAttribute("title", c.text);
      expect(b).toHaveAccessibleName(expect.stringContaining(c.text));
      expect(b).toHaveTextContent(c.as === "@ana" ? "A" : "B");
    }
  });

  it("a rung other chip shows a check, dims to 70% and stays clickable", async () => {
    const { placeCall } = setup();
    await userEvent.click(screen.getByTestId("other-sealed"));
    expect(placeCall).toHaveBeenCalledWith(expect.objectContaining({ callerJack: "@ana" }));
    expect(within(screen.getByTestId("other-sealed")).getByTestId("chip-rung")).toBeInTheDocument();
    expect(screen.getByTestId("other-sealed")).toHaveClass("opacity-70");
    expect(screen.getByTestId("other-quote")).not.toHaveClass("opacity-70");
    await userEvent.click(screen.getByTestId("other-sealed"));
    expect(placeCall).toHaveBeenCalledTimes(2);
  });

  it("shows the error when ringing fails", async () => {
    setup({ api: { placeCall: vi.fn(async () => { throw new Error("The switchboard is unreachable."); }) } as never });
    await userEvent.click(screen.getByTestId("attack-1"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The switchboard is unreachable.");
  });
});

describe("TryDrawer", () => {
  const setup = (over: Partial<React.ComponentProps<typeof TryDrawer>> = {}) =>
    render(<TryDrawer api={{ placeCall: vi.fn(), questions } as never} jacks={JACKS} lines={[]} viewer="@ana" mode="sandbox" slackOnline={false} feed={[]} onResults={() => {}} {...over} />);
  beforeEach(() => window.sessionStorage.clear());

  const toggle = () => screen.getByRole("button", { name: /Try it without Slack/ });

  it("is open by default in sandbox, with aria-expanded and aria-controls pointing at the body", () => {
    setup({ slackOnline: true });
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    const body = document.getElementById(toggle().getAttribute("aria-controls")!)!;
    expect(body).toBeVisible();
    expect(within(body).getByLabelText("Ask as")).toBeVisible();
    expect(within(body).getByTestId("attack-1")).toBeVisible();
  });

  it("is open when Slack is offline, and closed when Slack is online", () => {
    const { unmount } = setup({ mode: "local", slackOnline: false });
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    unmount();
    setup({ mode: "local", slackOnline: true });
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Ask as")).not.toBeVisible();
  });

  it("keeps the person's choice in sessionStorage and uses it next time", async () => {
    const { unmount } = setup({ mode: "local", slackOnline: true });
    await userEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(window.sessionStorage.getItem("seance.try-open")).toBe("1");
    unmount();
    setup({ mode: "local", slackOnline: true });
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(toggle());
    expect(window.sessionStorage.getItem("seance.try-open")).toBe("0");
  });

  it("puts the composer above the guided demo", () => {
    setup();
    const ask = screen.getByLabelText("Ask as");
    expect(ask.compareDocumentPosition(screen.getByTestId("guided-demo")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
