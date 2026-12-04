"use client";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type { Api } from "@/lib/api";
import { readTryOpen, tryOpenDefault, writeTryOpen } from "@/lib/guided";
import type { CallResult, Jack, LineView, Mode } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Composer } from "./composer";
import { GuidedDemo } from "./guided-demo";

export interface TryDrawerProps {
  api: Pick<Api, "placeCall" | "questions"> & Partial<Pick<Api, "demoFresh">>;
  jacks: readonly Jack[];
  lines: readonly LineView[];
  viewer: string | undefined;
  mode: Mode | undefined;
  slackOnline: boolean | undefined;
  feed: readonly CallResult[];
  onResults(results: CallResult[]): void;
  /** After Start over reset the visitor's exchange (sandbox only). */
  onFresh?(): void;
  /** The exchange's epoch, so the guided demo restarts when its exchange did. */
  epoch?: string | undefined;
  /** Controlled open state. When omitted the drawer keeps its own, from sessionStorage and the mode. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
}

/** "Try it without Slack": the ask box and the guided demo. Open on the hosted demo or when Slack is offline; the person's choice is kept for the session. */
export function TryDrawer({ api, jacks, lines, viewer, mode, slackOnline, feed, onResults, onFresh, epoch, open: openProp, onOpenChange }: TryDrawerProps) {
  const [choice, setChoice] = useState<boolean | undefined>(() => readTryOpen());
  const open = openProp ?? choice ?? tryOpenDefault(mode, slackOnline);
  const id = useId();
  return (
    <section id="try-drawer" aria-labelledby={`${id}-head`} className="walnut flex flex-col rounded-2xl shadow-[0_30px_60px_rgba(0,0,0,.5)]">
      <h2 id={`${id}-head`} className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={() => {
            setChoice(!open);
            writeTryOpen(!open);
            onOpenChange?.(!open);
          }}
          className="flex min-h-10 w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2 text-left"
        >
          <span className="plate">Try it without Slack</span>
          <ChevronDown aria-hidden className={cn("h-4 w-4 text-gilt transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      <div id={`${id}-body`} hidden={!open}>
        <div className="flex flex-col gap-3 px-3.5 pb-3.5">
          <Composer api={api} jacks={jacks} viewer={viewer} lines={lines} onResults={onResults} />
          <GuidedDemo api={api} mode={mode} onFresh={onFresh} epoch={epoch} jacks={jacks} lines={lines} feed={feed} onResults={onResults} />
        </div>
      </div>
    </section>
  );
}
