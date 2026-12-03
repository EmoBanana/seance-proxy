import type { App } from "../app";
import { HttpError, json } from "../http";
import { route } from "./common";

/** Read-only. Only the question templates: `says` is what a NOT_ANSWERABLE reply already lists. Never secrets, files or values. */
export function agentsApi(app: App) {
  return {
    questions: route(app, "agents.questions", async (_req, params) => {
      const jack = params.jack ?? "";
      const person = app.store.people().find((p) => p.jack === jack);
      if (!person || person.answeredBy !== "vault") throw new HttpError(404, "NOT_FOUND");
      const vault = await app.vaults.get(jack);
      const questions = vault?.status.state === "ok" ? vault.status.policy.questions.map((q) => ({ id: q.id, topic: q.topic, says: q.says })) : [];
      return json({ jack, questions });
    }),
  };
}
