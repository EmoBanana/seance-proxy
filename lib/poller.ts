/**
 * A small poll loop with everything injected, so tests need no browser. One fetch at a time; the next one is scheduled
 * after the last settles. While the tab is hidden it polls once every 30 s (or at its own interval, if that is slower),
 * which keeps a forgotten tab from spending the hosted demo's cache reads; `refresh()` on becoming visible polls at once.
 */
export const HIDDEN_POLL_MS = 30_000;

export interface PollerDeps<T> {
  fn(signal: AbortSignal): Promise<T>;
  onData(data: T): void;
  onError(error: unknown): void;
  everyMs: number;
  /** The interval while hidden. Defaults to `HIDDEN_POLL_MS`; never faster than `everyMs`. */
  hiddenEveryMs?: number;
  isVisible(): boolean;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

export interface Poller {
  start(): void;
  stop(): void;
  /** Fetch now (also the way to resume after the tab becomes visible). */
  refresh(): void;
}

export function createPoller<T>(d: PollerDeps<T>): Poller {
  const set = d.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clear = d.clearTimeout ?? ((h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
  let timer: unknown;
  let ctl: AbortController | undefined;
  let running = false;
  let inFlight = false;
  const now = d.now ?? Date.now;
  const hiddenMs = Math.max(d.everyMs, d.hiddenEveryMs ?? HIDDEN_POLL_MS);
  let lastFetch = -Infinity;

  const schedule = (ms: number) => {
    if (!running) return;
    timer = set(tick, ms);
  };
  const tick = async () => {
    clear(timer);
    if (!running) return;
    if (inFlight) return;
    // Hidden tab: wait out the slow interval from the last fetch.
    if (!d.isVisible()) {
      const wait = lastFetch + hiddenMs - now();
      if (wait > 0) return schedule(wait);
    }
    inFlight = true;
    lastFetch = now();
    ctl = new AbortController();
    const mine = ctl;
    try {
      const data = await d.fn(mine.signal);
      if (running && !mine.signal.aborted) d.onData(data);
    } catch (e) {
      if (running && !mine.signal.aborted) d.onError(e);
    } finally {
      inFlight = false;
      schedule(d.isVisible() ? d.everyMs : hiddenMs);
    }
  };
  return {
    start() {
      if (running) return;
      running = true;
      // Started in a hidden tab: the first fetch waits like any hidden poll (or until the tab is shown).
      if (!d.isVisible()) lastFetch = now();
      void tick();
    },
    stop() {
      running = false;
      clear(timer);
      ctl?.abort();
    },
    refresh() {
      if (running) void tick();
    },
  };
}
