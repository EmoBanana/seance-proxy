import { SwitchboardDown, type ExchangeClient } from "./exchange-client";
import type { Logger } from "./types";

export const HEARTBEAT_EVERY_MS = 30_000;

/** Posts a heartbeat at once and then every 30 s so the UI shows Slack as connected. A failed beat is logged and never stops the next. */
export function startHeartbeat(deps: {
  exchange: Pick<ExchangeClient, "heartbeat">;
  log: Logger;
  intervalMs?: number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (handle: unknown) => void;
}): () => void {
  const every = deps.intervalMs ?? HEARTBEAT_EVERY_MS;
  const set = deps.setInterval ?? ((fn, ms) => globalThis.setInterval(fn, ms));
  const clear = deps.clearInterval ?? ((h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>));

  const beat = () => {
    deps.exchange.heartbeat().catch((e: unknown) => deps.log({ event: "heartbeat_error", code: e instanceof SwitchboardDown ? e.code : "UNEXPECTED" }));
  };
  beat();
  const handle = set(beat, every);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clear(handle);
  };
}
