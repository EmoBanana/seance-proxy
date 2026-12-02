"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPoller, type Poller } from "./poller";

export const POLL_MS = 1500;

export interface PollResult<T> {
  data: T | undefined;
  error: unknown;
  refresh(): void;
}

/**
 * Polls `fn` every `everyMs`. `key` identifies what is being polled (for example the viewer): when it changes, the old
 * request is aborted, the old data is dropped and a new fetch starts at once. Polling pauses while the tab is hidden.
 * A failed poll keeps the last data and sets `error` until the next success.
 */
export function usePoll<T>(fn: (signal: AbortSignal) => Promise<T>, opts: { key: string; everyMs?: number; enabled?: boolean }): PollResult<T> {
  const { key, everyMs = POLL_MS, enabled = true } = opts;
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const pollerRef = useRef<Poller | undefined>(undefined);

  useEffect(() => {
    setState({ key });
    if (!enabled) return;
    const poller = createPoller<T>({
      fn: (s) => fnRef.current(s),
      onData: (data) => setState({ key, data }),
      onError: (error) => setState((s) => (s.key === key ? { ...s, error } : { key, error })),
      everyMs,
      isVisible: () => typeof document === "undefined" || document.visibilityState === "visible",
    });
    pollerRef.current = poller;
    poller.start();
    const onVisible = () => document.visibilityState === "visible" && poller.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      poller.stop();
    };
  }, [key, everyMs, enabled]);

  const refresh = useCallback(() => pollerRef.current?.refresh(), []);
  return { data: state.key === key ? state.data : undefined, error: state.key === key ? state.error : undefined, refresh };
}
