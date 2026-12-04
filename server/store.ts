import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Config, Clock } from "./env";
import { buildSeed, type Seed } from "./seed";
import type { AnswerInfo, CallResult, Person, QueuedCall, Settings } from "./types";
import type { FileObserver } from "./vault/policy";
import { emptyState, type State } from "../core/types";

/** Low-level key/value collections. The two adapters (memory, sqlite) implement only this. */
export interface Backend {
  readonly kind: "memory" | "sqlite";
  all(coll: string): Array<[string, unknown]>;
  get(coll: string, id: string): unknown;
  put(coll: string, id: string, value: unknown): void;
  remove(coll: string, id: string): void;
  clear(coll: string): void;
  transaction<T>(fn: () => T): T;
  close(): void;
}

export const COLLECTIONS = [
  "jacks",
  "lines",
  "calls",
  "answers",
  "tickets",
  "secrets",
  "knowledge",
  "cache",
  "settings",
  "people",
  "results",
  "queue",
  "meta",
] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** Every collection of a memory backend as `[id, serialized JSON]` pairs, in `COLLECTIONS` order. */
export type BackendDump = Record<string, Array<[string, string]>>;

export class MemoryBackend implements Backend {
  readonly kind = "memory" as const;
  private readonly data = new Map<string, Map<string, string>>();
  /** Goes up on every `put`, `remove` and `clear`, so it rises whenever anything in the store changes. Reads leave it alone. */
  rev = 0;
  private coll(c: string) {
    let m = this.data.get(c);
    if (!m) this.data.set(c, (m = new Map()));
    return m;
  }
  all(c: string): Array<[string, unknown]> {
    return [...this.coll(c)].map(([k, v]) => [k, JSON.parse(v)]);
  }
  get(c: string, id: string): unknown {
    const v = this.coll(c).get(id);
    return v === undefined ? undefined : JSON.parse(v);
  }
  put(c: string, id: string, value: unknown): void {
    this.coll(c).set(id, JSON.stringify(value));
    this.rev++;
  }
  remove(c: string, id: string): void {
    this.coll(c).delete(id);
    this.rev++;
  }
  clear(c: string): void {
    this.coll(c).clear();
    this.rev++;
  }
  dump(): BackendDump {
    const out: BackendDump = {};
    for (const c of COLLECTIONS) out[c] = [...this.coll(c)];
    return out;
  }
  /** A backend holding exactly these serialized values, at this `rev`. */
  static fromDump(collections: BackendDump, rev: number): MemoryBackend {
    const b = new MemoryBackend();
    for (const [c, pairs] of Object.entries(collections)) {
      const m = b.coll(c);
      for (const [id, json] of pairs) m.set(id, json);
    }
    b.rev = rev;
    return b;
  }
  transaction<T>(fn: () => T): T {
    return fn();
  }
  close(): void {}
}

type SqliteDb = {
  prepare(sql: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown; run(...a: unknown[]): unknown };
  exec(sql: string): void;
  transaction<T>(fn: () => T): () => T;
  close(): void;
  pragma(s: string): unknown;
};

export class SqliteBackend implements Backend {
  readonly kind = "sqlite" as const;
  constructor(private readonly db: SqliteDb) {
    db.pragma("journal_mode = WAL");
    for (const c of COLLECTIONS) db.exec(`CREATE TABLE IF NOT EXISTS ${c} (id TEXT PRIMARY KEY, json TEXT NOT NULL)`);
  }
  private known(c: string): string {
    if (!(COLLECTIONS as readonly string[]).includes(c)) throw new Error("unknown collection");
    return c;
  }
  all(c: string): Array<[string, unknown]> {
    return (this.db.prepare(`SELECT id, json FROM ${this.known(c)}`).all() as Array<{ id: string; json: string }>).map((r) => [r.id, JSON.parse(r.json)]);
  }
  get(c: string, id: string): unknown {
    const r = this.db.prepare(`SELECT json FROM ${this.known(c)} WHERE id = ?`).get(id) as { json: string } | undefined;
    return r ? JSON.parse(r.json) : undefined;
  }
  put(c: string, id: string, value: unknown): void {
    this.db.prepare(`INSERT INTO ${this.known(c)} (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json`).run(id, JSON.stringify(value));
  }
  remove(c: string, id: string): void {
    this.db.prepare(`DELETE FROM ${this.known(c)} WHERE id = ?`).run(id);
  }
  clear(c: string): void {
    this.db.prepare(`DELETE FROM ${this.known(c)}`).run();
  }
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }
  close(): void {
    this.db.close();
  }
}

const STATE_COLLECTIONS = ["jacks", "lines", "calls", "secrets", "knowledge", "cache"] as const;
const pad = (n: number) => String(n).padStart(8, "0");

export interface Store {
  readonly kind: "memory" | "sqlite";
  /** The engine state as of the last update. */
  state(): State;
  /** Runs one engine step at a time: loads the state, applies `fn`, persists the new state. */
  update<T>(fn: (s: State) => { state: State; result: T }): Promise<T>;
  people(): Person[];
  settings(): Settings;
  setSettings(s: Settings): void;
  results: {
    put(r: CallResult): void;
    get(id: string): CallResult | undefined;
    byRef(ref: string): CallResult | undefined;
    since(t: number): CallResult[];
  };
  answers: { put(callId: string, info: AnswerInfo): void; get(callId: string): AnswerInfo | undefined; all(): Record<string, AnswerInfo> };
  queue: {
    put(q: QueuedCall): void;
    get(callId: string): QueuedCall | undefined;
    remove(callId: string): void;
    all(): QueuedCall[];
  };
  meta: { get<T>(key: string): T | undefined; set(key: string, value: unknown): void };
  /** Wipes everything and seeds again from data/ and the vault policies. */
  reset(): Promise<void>;
  close(): void;
}

export interface StoreDeps {
  config: Config;
  clock: Clock;
  observer?: FileObserver;
  /** Tests can supply a backend; otherwise one is chosen from `config.mode`. */
  backend?: Backend;
}

async function chooseBackend(config: Config): Promise<Backend> {
  // Never open sqlite on Vercel, whatever MODE says: the native module and a writable disk are not there.
  if (config.mode === "sandbox" || process.env.VERCEL) return new MemoryBackend();
  const mod = await import("better-sqlite3");
  const Database = (mod as unknown as { default: new (file: string) => SqliteDb }).default;
  const file = path.resolve(config.root, config.dbPath);
  mkdirSync(path.dirname(file), { recursive: true });
  return new SqliteBackend(new Database(file));
}

/** MODE=local uses sqlite at DB_PATH; MODE=sandbox uses memory and creates no file. */
export async function createStore(deps: StoreDeps): Promise<Store> {
  const { config, clock } = deps;
  const backend = deps.backend ?? (await chooseBackend(config));
  let current: State = emptyState();
  let tail: Promise<unknown> = Promise.resolve();

  const toRecord = <T>(coll: string): Record<string, T> => Object.fromEntries(backend.all(coll)) as Record<string, T>;

  function loadState(): State {
    const chain = backend
      .all("tickets")
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, t]) => t) as State["chain"];
    const sealed = (backend.get("meta", "sealed") as State["sealed"] | undefined) ?? { everyone: [], byJack: {} };
    return {
      jacks: toRecord("jacks"),
      lines: toRecord("lines"),
      calls: toRecord("calls"),
      secrets: toRecord("secrets"),
      knowledge: toRecord("knowledge"),
      cache: toRecord("cache"),
      chain,
      sealed,
    };
  }

  function persist(prev: State, next: State): void {
    if (prev === next) return;
    backend.transaction(() => {
      for (const c of STATE_COLLECTIONS) {
        const a = prev[c] as Record<string, unknown>;
        const b = next[c] as Record<string, unknown>;
        if (a === b) continue;
        for (const id of Object.keys(a)) if (!(id in b)) backend.remove(c, id);
        for (const [id, v] of Object.entries(b)) if (a[id] !== v) backend.put(c, id, v);
      }
      const n = Math.max(prev.chain.length, next.chain.length);
      for (let i = 0; i < n; i++) {
        const t = next.chain[i];
        if (t === undefined) backend.remove("tickets", pad(i));
        else if (prev.chain[i] !== t) backend.put("tickets", pad(i), t);
      }
      if (prev.sealed !== next.sealed) backend.put("meta", "sealed", next.sealed);
    });
  }

  function writeSeed(seed: Seed): void {
    backend.transaction(() => {
      for (const c of COLLECTIONS) backend.clear(c);
      backend.put("meta", "seeded", true);
      backend.put("meta", "sealed", seed.state.sealed);
      for (const [id, j] of Object.entries(seed.state.jacks)) backend.put("jacks", id, j);
      for (const [id, l] of Object.entries(seed.state.lines)) backend.put("lines", id, l);
      for (const [id, s] of Object.entries(seed.state.secrets)) backend.put("secrets", id, s);
      for (const p of seed.people) backend.put("people", p.jack, p);
      backend.put("settings", "settings", seed.settings);
    });
  }

  async function seed(): Promise<void> {
    const settings = (backend.get("settings", "settings") as Settings | undefined) ?? { vaultFolders: {}, slackUsers: {} };
    const s = await buildSeed({ config, clock, settings, observer: deps.observer });
    writeSeed(s);
    current = loadState();
  }

  if (backend.get("meta", "seeded")) current = loadState();
  else await seed();

  const store: Store = {
    kind: backend.kind,
    state: () => current,
    update<T>(fn: (s: State) => { state: State; result: T }): Promise<T> {
      const run = tail.then(() => {
        const out = fn(current);
        persist(current, out.state);
        current = out.state;
        return out.result;
      });
      tail = run.catch(() => undefined);
      return run;
    },
    people: () => backend.all("people").map(([, p]) => p as Person),
    settings: () => (backend.get("settings", "settings") as Settings | undefined) ?? { vaultFolders: {}, slackUsers: {} },
    setSettings: (s) => backend.put("settings", "settings", s),
    results: {
      put: (r) => {
        backend.transaction(() => {
          backend.put("results", r.id, r);
          backend.put("meta", `ref:${r.ref}`, r.id);
        });
      },
      get: (id) => backend.get("results", id) as CallResult | undefined,
      byRef: (ref) => {
        const id = backend.get("meta", `ref:${ref}`) as string | undefined;
        return id ? (backend.get("results", id) as CallResult | undefined) : undefined;
      },
      since: (t) =>
        backend
          .all("results")
          .map(([, r]) => r as CallResult)
          .filter((r) => r.updatedAt >= t)
          .sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : 1)),
    },
    answers: {
      put: (callId, info) => backend.put("answers", callId, info),
      get: (callId) => backend.get("answers", callId) as AnswerInfo | undefined,
      all: () => toRecord<AnswerInfo>("answers"),
    },
    queue: {
      put: (q) => backend.put("queue", q.callId, q),
      get: (id) => backend.get("queue", id) as QueuedCall | undefined,
      remove: (id) => backend.remove("queue", id),
      all: () => backend.all("queue").map(([, q]) => q as QueuedCall),
    },
    meta: {
      get: <T,>(key: string) => backend.get("meta", `kv:${key}`) as T | undefined,
      set: (key, value) => backend.put("meta", `kv:${key}`, value),
    },
    async reset() {
      await tail;
      await seed();
    },
    close: () => backend.close(),
  };
  return store;
}
