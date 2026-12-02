/** A small poll loop with everything injected, so tests need no browser. One fetch at a time; the next one is scheduled after the last settles. */
export interface PollerDeps<T> {
  fn(signal: AbortSignal): Promise<T>;
  onData(data: T): void;
  onError(error: unknown): void;
  everyMs: number;
  isVisible(): boolean;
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

  const schedule = () => {
    if (!running) return;
    timer = set(tick, d.everyMs);
  };
  const tick = async () => {
    clear(timer);
    if (!running) return;
    if (!d.isVisible()) return schedule(); // hidden tab: wait, do not fetch
    if (inFlight) return;
    inFlight = true;
    ctl = new AbortController();
    const mine = ctl;
    try {
      const data = await d.fn(mine.signal);
      if (running && !mine.signal.aborted) d.onData(data);
    } catch (e) {
      if (running && !mine.signal.aborted) d.onError(e);
    } finally {
      inFlight = false;
      schedule();
    }
  };
  return {
    start() {
      if (running) return;
      running = true;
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
