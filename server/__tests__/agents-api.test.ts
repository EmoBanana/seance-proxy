import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { agentsApi } from "../api/agents";
import { resolveRoute } from "../api/router";
import { makeApp, req } from "./helpers";

const ask = async (jack: string, mode: "local" | "sandbox" = "sandbox") => {
  const app = await makeApp({ mode });
  return agentsApi(app).questions(req("GET", `/api/agents/${jack}/questions`), { jack });
};

describe("GET /api/agents/:jack/questions", () => {
  it("is routed as a GET", () => {
    expect(resolveRoute("GET", ["agents", "@finops", "questions"])).toMatchObject({ params: { jack: "@finops" } });
    expect(resolveRoute("POST", ["agents", "@finops", "questions"])).toBe("method");
  });

  it("lists FinOps's templates with their says texts", async () => {
    const res = await ask("@finops");
    expect(res.status).toBe(200);
    const body = await res.json();
    const policy = JSON.parse(readFileSync(path.join(process.cwd(), "vaults/finops/vault-policy.json"), "utf8")) as { questions: { id: string; topic: string; says: string }[] };
    expect(body.jack).toBe("@finops");
    expect(body.questions).toEqual(policy.questions.map((q) => ({ id: q.id, topic: q.topic, says: q.says })));
    expect(body.questions.map((q: { says: string }) => q.says)).toContain("Is {vendor} an approved vendor?");
  });

  it("holds no other policy keys, and no secrets, files or values", async () => {
    const body = await (await ask("@finops")).json();
    expect(Object.keys(body).sort()).toEqual(["jack", "questions"]);
    for (const q of body.questions) expect(Object.keys(q).sort()).toEqual(["id", "says", "topic"]);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/q4-budget|approved-vendors\.md|finops\.q4|"secret"|"file"|"answers"|modelReads|codeOnly/);
  });

  it("is 404 for an unknown jack, a person and a familiar", async () => {
    expect((await ask("@nobody")).status).toBe(404);
    expect((await ask("@ana")).status).toBe(404);
    expect((await ask("@wenn")).status).toBe(404);
  });
});
