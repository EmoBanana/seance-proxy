import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPoller } from "./poller";

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("poller", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const make = (over: Partial<Parameters<typeof createPoller<number>>[0]> = {}) => {
    let n = 0;
    const seen: number[] = [];
    const errors: unknown[] = [];
    let visible = true;
    const fn = vi.fn(async () => ++n);
    const p = createPoller<number>({ fn, onData: (d) => seen.push(d), onError: (e) => errors.push(e), everyMs: 1500, isVisible: () => visible, ...over });
    return { p, fn, seen, errors, setVisible: (v: boolean) => (visible = v) };
  };

  it("fetches at once and then every 1.5 s", async () => {
    const t = make();
    t.p.start();
    await flush();
    expect(t.seen).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1499);
    expect(t.seen).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.seen).toEqual([1, 2]);
    t.p.stop();
  });

  it("does not fetch while the tab is hidden, and fetches again once visible", async () => {
    const t = make();
    t.setVisible(false);
    t.p.start();
    await flush();
    await vi.advanceTimersByTimeAsync(6000);
    expect(t.fn).not.toHaveBeenCalled();
    t.setVisible(true);
    t.p.refresh();
    await flush();
    expect(t.seen).toEqual([1]);
    t.p.stop();
  });

  it("while hidden, a poll waits 30 s; on becoming visible it polls at once and goes back to 1.5 s (spec 18)", async () => {
    const t = make();
    t.p.start();
    await flush();
    expect(t.seen).toEqual([1]);
    t.setVisible(false);
    // The poll due at 1.5 s finds the tab hidden and waits until 30 s after the last fetch.
    await vi.advanceTimersByTimeAsync(29_999);
    expect(t.seen).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.seen).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(t.seen).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.seen).toEqual([1, 2, 3]);
    // Visible again (use-poll calls refresh on visibilitychange): at once, then every 1.5 s.
    await vi.advanceTimersByTimeAsync(4000);
    t.setVisible(true);
    t.p.refresh();
    await flush();
    expect(t.seen).toEqual([1, 2, 3, 4]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(t.seen).toEqual([1, 2, 3, 4, 5]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(t.seen).toEqual([1, 2, 3, 4, 5, 6]);
    t.p.stop();
  });

  it("a poll slower than 30 s keeps its own interval while hidden", async () => {
    const t = make({ everyMs: 60_000 });
    t.p.start();
    await flush();
    t.setVisible(false);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(t.seen).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.seen).toEqual([1, 2]);
    t.p.stop();
  });

  it("an error is reported, the loop continues and the next success arrives", async () => {
    let fail = true;
    const t = make({ fn: async () => { if (fail) throw new Error("down"); return 7; } });
    t.p.start();
    await flush();
    expect(t.errors).toHaveLength(1);
    fail = false;
    await vi.advanceTimersByTimeAsync(1500);
    expect(t.seen).toEqual([7]);
    t.p.stop();
  });

  it("stop aborts the request in flight and drops its answer", async () => {
    let signal: AbortSignal | undefined;
    let release: (n: number) => void = () => {};
    const t = make({ fn: (s) => { signal = s; return new Promise<number>((r) => (release = r)); } });
    t.p.start();
    await flush();
    t.p.stop();
    expect(signal?.aborted).toBe(true);
    release(9);
    await flush();
    expect(t.seen).toEqual([]);
  });
});
