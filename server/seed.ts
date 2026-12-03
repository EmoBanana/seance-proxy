import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { allowedAnswersSchema, emptyState, type Jack, type Line, type Secret, type State, WINDOW_DAYS } from "../core/types";
import type { Clock, Config } from "./env";
import type { Person, Settings } from "./types";
import { loadVault, type FileObserver } from "./vault/policy";

const personSchema = z.object({
  jack: z.string().regex(/^@[A-Za-z0-9_-]+$/),
  name: z.string().min(1),
  kind: z.enum(["person", "team"]),
  answeredBy: z.enum(["vault", "familiar", "none"]),
  vault: z.string().optional(),
  tags: z.array(z.string()).optional(),
  panel: z.string().min(1).max(40).optional(),
  slackUserId: z.string().optional(),
});

const lineSeedSchema = z.object({
  id: z.string().min(1),
  from: z.string(),
  to: z.string(),
  topics: z.array(z.string()).min(1),
  allowedAnswers: allowedAnswersSchema,
  budgetBits: z.number().nonnegative(),
  askFirst: z.boolean().default(false),
  status: z.enum(["REQUESTED", "OPEN", "DEAD", "POSSESSED", "CLOSED"]).optional(),
  approvedBy: z.string().optional(),
  requestedBy: z.string().optional(),
  reason: z.string().max(200).optional(),
});

const sealedSchema = z
  .object({ everyone: z.array(z.string()).default([]) })
  .catchall(z.array(z.string()).or(z.string()));

export interface Seed {
  state: State;
  people: Person[];
  settings: Settings;
}

export interface SeedDeps {
  config: Config;
  clock: Clock;
  settings: Settings;
  observer?: FileObserver;
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, "utf8"));
}

/** Where a team's vault lives: a Settings override, or the folder named in people.json (relative to the repo root). */
export function vaultFolderFor(config: Config, settings: Settings, person: Pick<Person, "jack" | "vault">): string | undefined {
  const chosen = settings.vaultFolders[person.jack] ?? person.vault;
  return chosen ? path.resolve(config.root, chosen) : undefined;
}

/** The secrets a valid policy declares, as the engine's `Secret` records. Broken or missing policies declare none. */
export async function secretsFromVault(folder: string, owner: string, observer?: FileObserver): Promise<Secret[]> {
  const vault = await loadVault(folder, observer);
  if (vault.status.state !== "ok") return [];
  return vault.status.policy.secrets.map((s) => ({ key: s.key, owner, label: s.label, lo: s.lo, hi: s.hi, floor: s.floor }));
}

/**
 * Builds the starting state from data/people.json, data/lines.json (budgetBits × 1000 millibits; no status means OPEN with
 * its approvedBy; REQUESTED stays requested), data/sealed.json and each team's vault-policy.json (secrets).
 */
export async function buildSeed(deps: SeedDeps): Promise<Seed> {
  const { config, clock, settings } = deps;
  const dataDir = path.join(config.root, "data");
  const now = clock.now();

  const people = z.array(personSchema).parse(await readJson(path.join(dataDir, "people.json")));
  const lineSeeds = z.array(lineSeedSchema).parse(await readJson(path.join(dataDir, "lines.json")));
  const sealedRaw = sealedSchema.parse(await readJson(path.join(dataDir, "sealed.json")));

  const state = emptyState();
  const jacks: Record<string, Jack> = {};
  for (const p of people) jacks[p.jack] = { id: p.jack, name: p.name, kind: p.kind, owners: [] };

  const lines: Record<string, Line> = {};
  for (const l of lineSeeds) {
    const status = l.status ?? "OPEN";
    const line: Line = {
      id: l.id,
      from: l.from,
      to: l.to,
      topics: l.topics,
      allowedAnswers: l.allowedAnswers,
      budgetMillibits: Math.round(l.budgetBits * 1000),
      windowStart: now,
      windowDays: WINDOW_DAYS,
      spentMillibits: 0,
      askFirst: l.askFirst,
      status,
      ...(status === "OPEN" ? { approvedBy: l.approvedBy ?? l.to, approvedAt: now } : {}),
      ...(status === "REQUESTED" ? { requestedBy: l.requestedBy ?? l.from, ...(l.reason ? { reason: l.reason } : {}) } : {}),
    };
    lines[line.id] = line;
  }

  const secrets: Record<string, Secret> = {};
  for (const p of people) {
    const folder = vaultFolderFor(config, settings, p);
    if (!folder || p.answeredBy !== "vault") continue;
    for (const s of await secretsFromVault(folder, p.jack, deps.observer)) secrets[s.key] = s;
  }

  const { everyone, ...rest } = sealedRaw;
  const byJack: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(rest)) if (k.startsWith("@") && Array.isArray(v)) byJack[k] = v;

  return {
    state: { ...state, jacks, lines, secrets, sealed: { everyone, byJack } },
    people,
    settings,
  };
}
