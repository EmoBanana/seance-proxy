import type { Clock } from "../env";

export const TEN_MINUTES_MS = 10 * 60 * 1000;

export interface Quota {
  /** Counts one model call for `ip`. False when the per-IP or the daily cap is used up (nothing is counted then). */
  take(ip: string): boolean;
  remainingToday(): number;
  reset(): void;
}

/** In-memory counters: per IP per 10 minutes, and per Pacific-time day (the Gemini free tier resets at midnight Pacific). Only used for sandbox + gemini. */
export function createQuota(opts: { perIpPer10Min: number; perDay: number; clock: Pick<Clock, "now"> }): Quota {
  const perIp = new Map<string, number[]>();
  let day = "";
  let dayCount = 0;
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = () => fmt.format(new Date(opts.clock.now()));
  const rollDay = () => {
    const d = today();
    if (d !== day) {
      day = d;
      dayCount = 0;
    }
  };
  return {
    take(ip) {
      const now = opts.clock.now();
      rollDay();
      if (dayCount >= opts.perDay) return false;
      const recent = (perIp.get(ip) ?? []).filter((t) => now - t < TEN_MINUTES_MS);
      if (recent.length >= opts.perIpPer10Min) {
        perIp.set(ip, recent);
        return false;
      }
      recent.push(now);
      perIp.set(ip, recent);
      dayCount++;
      if (perIp.size > 5000) for (const [k, v] of perIp) if (v.every((t) => now - t >= TEN_MINUTES_MS)) perIp.delete(k);
      return true;
    },
    remainingToday() {
      rollDay();
      return Math.max(0, opts.perDay - dayCount);
    },
    reset() {
      perIp.clear();
      day = "";
      dayCount = 0;
    },
  };
}
