// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePoll } from "./use-poll";

let visibility: DocumentVisibilityState = "visible";
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
};
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("usePoll in a hidden tab (spec 18)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("polls every 30 s while hidden and at once when the tab is visible again", async () => {
    let n = 0;
    const fn = vi.fn(async () => ++n);
    const { result, unmount } = renderHook(() => usePoll(fn, { key: "state" }));
    await act(flush);
    expect(fn).toHaveBeenCalledTimes(1);

    act(() => setVisibility("hidden"));
    await act(() => vi.advanceTimersByTimeAsync(29_999));
    expect(fn).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(fn).toHaveBeenCalledTimes(2);
    expect(result.current.data).toBe(2);

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(fn).toHaveBeenCalledTimes(2);
    act(() => setVisibility("visible"));
    await act(flush);
    expect(fn).toHaveBeenCalledTimes(3);
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(fn).toHaveBeenCalledTimes(4);
    unmount();
  });
});
