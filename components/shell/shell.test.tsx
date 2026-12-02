// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ModelView } from "@/lib/types";
import { Nav } from "./nav";
import { ModelChip } from "./model-chip";
import { SandboxBanner } from "./sandbox-banner";
import { FamiliarChip, ModeBadge, SlackChip } from "./status-chips";
import { ViewerSwitch } from "./viewer-switch";

const model = (o: Partial<ModelView>): ModelView => ({ provider: "gemini", model: "gemma-4-26b-a4b-it", status: "ok", ...o });

describe("ModelChip", () => {
  it("is teal with the model name when it answers", () => {
    render(<ModelChip model={model({})} />);
    const c = screen.getByTestId("model-chip");
    expect(c).toHaveTextContent("gemma-4-26b-a4b-it");
    expect(c).toHaveAttribute("data-tone", "teal");
  });
  it('is amber "Rules" when there is no provider', () => {
    render(<ModelChip model={model({ provider: "rules", model: "rules", status: "rules" })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("Rules");
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "amber");
  });
  it("is amber Rules when today's quota is used up, even though the provider is gemini", () => {
    render(<ModelChip model={model({ quotaLeftToday: 0, quotaExhausted: true })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("Rules");
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "amber");
  });
  it("is neutral, with the status in words, when down or not called yet", () => {
    const { rerender } = render(<ModelChip model={model({ status: "down" })} />);
    expect(screen.getByTestId("model-chip")).toHaveAttribute("data-tone", "muted");
    expect(screen.getByTestId("model-chip")).toHaveTextContent("not answering");
    rerender(<ModelChip model={model({ status: "unknown" })} />);
    expect(screen.getByTestId("model-chip")).toHaveTextContent("not called yet");
  });
});

describe("Slack, Familiar and mode chips", () => {
  it("hides Slack in sandbox", () => {
    const { container } = render(<SlackChip mode="sandbox" online={true} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows Slack connected or not connected locally", () => {
    const { rerender } = render(<SlackChip mode="local" online={true} />);
    expect(screen.getByTestId("slack-chip")).toHaveTextContent("connected");
    rerender(<SlackChip mode="local" online={false} />);
    expect(screen.getByTestId("slack-chip")).toHaveTextContent("not connected");
  });
  it("Familiar is online when any familiar polled, offline otherwise", () => {
    const { rerender } = render(<FamiliarChip familiar={{ "@wenn": true }} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("online");
    rerender(<FamiliarChip familiar={{ "@wenn": false }} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("offline");
    rerender(<FamiliarChip familiar={undefined} />);
    expect(screen.getByTestId("familiar-chip")).toHaveTextContent("offline");
  });
  it("mode badge says Local or Sandbox", () => {
    const { rerender } = render(<ModeBadge mode="local" />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Local");
    rerender(<ModeBadge mode="sandbox" />);
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Sandbox");
  });
});

describe("SandboxBanner", () => {
  it("has both texts", () => {
    const { rerender } = render(<SandboxBanner quotaExhausted={false} />);
    expect(screen.getByTestId("sandbox-banner")).toHaveTextContent("Sandbox · sample files · Gemma 4 via the Gemini API. The full version runs Gemma 4 locally on a Mac, with Slack and Kiro Crew.");
    rerender(<SandboxBanner quotaExhausted />);
    expect(screen.getByTestId("sandbox-banner")).toHaveTextContent("Daily model quota used up · answering with rules until midnight Pacific time.");
  });
});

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
  it("lists the six pages and marks the current one", () => {
    render(<Nav pathname="/secrets" />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Lines", "Live calls", "Secrets", "Quarantine", "Audit log", "Settings"]);
    expect(screen.getByRole("link", { name: "Secrets" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Lines" })).not.toHaveAttribute("aria-current");
  });
  it("Lines is current only on the home page", () => {
    render(<Nav pathname="/" />);
    expect(screen.getByRole("link", { name: "Lines" })).toHaveAttribute("aria-current", "page");
  });
});
