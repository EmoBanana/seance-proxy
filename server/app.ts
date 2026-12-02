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
  /** Reseeds the store and clears the quota and the demo clock offset. */
  reset(): Promise<void>;
  close(): void;
}

export interface AppDeps {
  config: Config;
  base?: Clock;
  /** `undefined` selects from the config; `null` means no provider (rules only). */
  provider?: Provider | null;
  providerDeps?: ProviderDeps;
  observer?: FileObserver;
  backend?: Backend;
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
  const quota = createQuota({ perIpPer10Min: config.perIpPer10Min, perDay: config.perDay, clock });
  const llm = createLlm({ config, provider, quota, clock });
  const vaults = createVaults(config, store, deps.observer);
  const exchange = createExchange({ config, clock, store, llm, vaults });
  return {
    config,
    clock,
    store,
    llm,
    quota,
    vaults,
    exchange,
    async reset() {
      await store.reset();
      quota.reset();
    },
    close: () => store.close(),
  };
}

const KEY = "__seanceApp";

/** The running app for route handlers: created on first use, shared across requests. */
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
