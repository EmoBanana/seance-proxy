"use client";
import { Arrowed } from "@/components/arrowed";
import { NewLineForm } from "@/components/lines/new-line-form";
import type { NewLineBody } from "@/lib/api";
import { nameOf } from "@/lib/format";
import type { Terms, FormMode } from "@/lib/new-line";
import { modeFor } from "@/lib/new-line";
import { panelModeOf, type BayCell, type SelectionInput } from "@/lib/patchbay";
import { requestTitle } from "@/lib/requests";
import type { Approval, CallResult, Jack, SealedConfigView } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LineDetails } from "./line-panel";
import { ApprovalCard, RequestCard, approvalTitle } from "./request-panel";

export interface SidePanelProps extends SelectionInput {
  cell: BayCell | undefined;
  jacks: readonly Jack[];
  viewer: string | undefined;
  calls: readonly CallResult[];
  sealed: SealedConfigView | undefined;
  onApprove(id: string, changes: Partial<Terms>): Promise<void>;
  onDecline(id: string): Promise<void>;
  onDecide(callId: string, approve: boolean): Promise<void>;
  onClose(id: string): void;
  onRelease(id: string): void;
  onSubmitLine(mode: FormMode, body: NewLineBody): Promise<void>;
}

const Eyebrow = ({ children }: { children: string }) => <span className="eyebrow !text-sm !tracking-[0.18em]">{children}</span>;
const Title = ({ children }: { children: React.ReactNode }) => (
  <h2 id="side-title" className="m-0 font-display text-[28px] font-normal leading-[1.1] text-parchment [overflow-wrap:anywhere]">
    {children}
  </h2>
);

/** The sticky panel for the selected cell: a request to decide, a familiar approval, the line, or an empty jack to patch. */
export function SidePanel(p: SidePanelProps) {
  const { cell, jacks, owns, viewer, calls } = p;
  let edge = "border-line";
  let body: React.ReactNode = <p className="m-0 text-sm text-body">Pick a jack to read its line.</p>;
  let eyebrow = "The line";
  let title: React.ReactNode = "Nothing selected";

  if (cell) {
    const m = panelModeOf(cell, p);
    const lastOn = (id: string) => calls.filter((r) => r.lineId === id).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (m.mode === "request") {
      edge = "border-[#8A5A1A]";
      eyebrow = "Waiting for you";
      title = requestTitle(m.line, jacks);
      body = <RequestCard key={m.line.id} line={m.line} jacks={jacks} onApprove={p.onApprove} onDecline={p.onDecline} />;
    } else if (m.mode === "approval") {
      edge = "border-[#8A5A1A]";
      eyebrow = "Waiting for you";
      const q = (a: Approval) => calls.find((c) => c.id === a.callId)?.text;
      title = approvalTitle(m.approvals[0]!, jacks, q(m.approvals[0]!));
      body = (
        <div className="flex flex-col gap-5">
          {m.approvals.map((a, i) => (
            <ApprovalCard key={a.callId} approval={a} {...(i > 0 ? { title: approvalTitle(a, jacks, q(a)) } : {})} onDecide={p.onDecide} />
          ))}
          {m.line && (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              <Eyebrow>The line</Eyebrow>
              <LineDetails line={m.line} jacks={jacks} owns={owns} lastCall={lastOn(m.line.id)} onClose={p.onClose} onRelease={p.onRelease} />
            </div>
          )}
        </div>
      );
    } else if (m.mode === "line") {
      eyebrow = "The line";
      title = <Arrowed text={`${cell.fromName} → ${cell.toName}`} />;
      body = <LineDetails line={m.line} jacks={jacks} owns={owns} lastCall={lastOn(m.line.id)} onClose={p.onClose} onRelease={p.onRelease} />;
    } else {
      eyebrow = "An empty jack";
      title = <Arrowed text={`Patch ${cell.fromName} → ${cell.toName}`} />;
      const mode = modeFor(cell.to, owns);
      const mayAsk = viewer === "admin" || mode === "open" || viewer === cell.from;
      body = mayAsk ? (
        <NewLineForm key={cell.key} viewer={viewer} owns={owns} jacks={jacks} sealed={p.sealed} fixedFrom={cell.from} fixedTo={cell.to} compact labels={{ open: "Open the line", request: "Request the line" }} onSubmit={p.onSubmitLine} />
      ) : (
        <p className="m-0 text-sm leading-relaxed text-body">
          Only {cell.fromName} or {nameOf(jacks, cell.to)}'s owner can patch this line.
        </p>
      );
    }
  }

  return (
    <aside aria-labelledby="side-title" data-testid="side-panel" className={cn("flex min-w-0 flex-[1_1_330px] flex-col gap-4 rounded-[18px] border bg-card p-6 min-[900px]:sticky min-[900px]:top-6", edge)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Title>{title}</Title>
      {body}
    </aside>
  );
}
