import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SwitchboardDown } from "../exchange-client";
import { startHeartbeat } from "../heartbeat";
import { logSink } from "./helpers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("heartbeat", () => {
  it("beats at once and then once every 30 s", async () => {
    const heartbeat = vi.fn(async () => {});
    const stop = startHeartbeat({ exchange: { heartbeat }, log: () => {} });
    expect(heartbeat).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(heartbeat).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(heartbeat).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(heartbeat).toHaveBeenCalledTimes(4);
    stop();
  });

  it("logs a failed beat by code and still sends the next one", async () => {
    const sink = logSink();
    const heartbeat = vi.fn().mockRejectedValueOnce(new SwitchboardDown("NETWORK")).mockResolvedValue(undefined);
    const stop = startHeartbeat({ exchange: { heartbeat }, log: sink.log });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(heartbeat).toHaveBeenCalledTimes(2);
    expect(sink.events).toEqual([{ event: "heartbeat_error", code: "NETWORK" }]);
    stop();
  });

  it("stop() ends the timer, and is safe to call twice", async () => {
    const heartbeat = vi.fn(async () => {});
    const stop = startHeartbeat({ exchange: { heartbeat }, log: () => {} });
    stop();
    stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(heartbeat).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
