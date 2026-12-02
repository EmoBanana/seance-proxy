import fs from "node:fs";
import { z } from "zod";
import type { Person } from "./types";

const personSchema = z.object({
  jack: z.string().regex(/^@[A-Za-z0-9_-]{1,40}$/),
  name: z.string().min(1),
  kind: z.enum(["person", "team"]),
  answeredBy: z.enum(["vault", "familiar", "none"]),
  vault: z.string().optional(),
  tags: z.array(z.string()).optional(),
  slackUserId: z.string().optional(),
});

/** Reads `data/people.json`. Read only: the bot never writes it. */
export function loadPeople(file: string): Person[] {
  return z.array(personSchema).parse(JSON.parse(fs.readFileSync(file, "utf8"))) as Person[];
}

/** Slack user ID to jack: `slackUserId` from people.json, then `slackUsers` from the Exchange settings, which wins on a conflict. */
export function slackUserMap(people: readonly Person[], settings: { slackUsers: Record<string, string> }): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of people) if (p.slackUserId) map.set(p.slackUserId, p.jack);
  for (const [id, jack] of Object.entries(settings.slackUsers)) if (people.some((p) => p.jack === jack)) map.set(id, jack);
  return map;
}
