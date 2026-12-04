import { randomUUID } from "node:crypto";
import { createExchange, type Exchange } from "./exchange";
import { loadConfig, systemClock, type Clock, type Config } from "./env";
import { createLlm, selectProvider, type ProviderDeps } from "./llm/provider";
import { createQuota, type Quota } from "./llm/quota";
import type { Llm, Provider } from "./llm/types";
import { createStore, type Backend, type Store } from "./store";
import type { FileObserver } from "./vault/policy";
import { createVaults, type VaultRegistry } from "./vaults";

export interface App {
  config: Config;
  /** Time with the demo offset applied. */
  clock: Clock;
  store: Store;
  llm: Llm;
  quota: Quota;
  vaults: VaultRegistry;
  exchange: Exchange;
  /**
   * An opaque value that changes whenever this app's state starts over: a new app (a new room, a server restart) and
   * every `reset()`. The guided demo compares it with the one it stored to notice that its exchange is gone. It says
   * nothing about the room id or the cookie.
   */
  readonly epoch: string;
  /** Reseeds the store and clears the demo clock offset, and the quota when the app owns it. */
  reset(): Promise<void>;
  close(): void;
}

export interface AppDeps {
  config: Config;
  base?: Clock;
  /** `undefined` selects from the config; `null` means no provider (rules only). Sandbox rooms pass one shared provider. */
  provider?: Provider | null;
  providerDeps?: ProviderDeps;
  /**
   * A quota shared with other apps (the sandbox rooms). When given, `reset()` leaves it alone, so starting over never
   * unlocks more model calls. When omitted, the app makes its own and `reset()` clears it.
   */
  quota?: Quota;
  observer?: FileObserver;
  backend?: Backend;
  /** The epoch to start with. A sandbox room rebuilt from the shared cache keeps the one it had; otherwise a new one. */
  epoch?: string;
}

export async function createApp(deps: AppDeps): Promise<App> {
  const { config } = deps;
  const base = deps.base ?? systemClock();
  const store = await createStore({ config, clock: base, observer: deps.observer, backend: deps.backend });
  const clock: Clock = {
    now: () => base.now() + (store.meta.get<number>("clockOffset") ?? 0),
    newId: () => base.newId(),
  };
  const provider = deps.provider === undefined ? await selectProvider(config, deps.providerDeps) : (deps.provider ?? undefined);
  const ownQuota = !deps.quota;
  const quota = deps.quota ?? createQuota({ perIpPer10Min: config.perIpPer10Min, perDay: config.perDay, clock });
  const llm = createLlm({ config, provider, quota, clock });
  const vaults = createVaults(config, store, deps.observer);
  const exchange = createExchange({ config, clock, store, llm, vaults });
  let epoch = deps.epoch ?? randomUUID();
  return {
    config,
    clock,
    store,
    llm,
    quota,
    vaults,
    exchange,
    get epoch() {
      return epoch;
    },
    async reset() {
      await store.reset();
      if (ownQuota) quota.reset();
      epoch = randomUUID();
    },
    close: () => store.close(),
  };
}

const KEY = "__seanceApp";

/** The running app for route handlers in local mode: created on first use, shared across requests. Sandbox mode uses rooms (`server/rooms.ts`). */
export function getApp(): Promise<App> {
  const g = globalThis as unknown as Record<string, Promise<App> | undefined>;
  if (!g[KEY]) {
    const p = createApp({ config: loadConfig() });
    g[KEY] = p;
    // A failed start must not be cached for the life of the instance.
    p.catch(() => {
      if (g[KEY] === p) g[KEY] = undefined;
    });
  }
  return g[KEY] as Promise<App>;
}
