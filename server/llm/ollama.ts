import type { Config } from "../env";
import type { ModelBackend } from "./provider";

export interface OllamaLike {
  chat(req: {
    model: string;
    messages: Array<{ role: "system" | "user"; content: string }>;
    format: Record<string, unknown>;
    stream: false;
    think: false;
    options: { temperature: number };
  }): Promise<{ message: { content: string } }>;
  list(): Promise<{ models: Array<{ name: string }> }>;
}

export const OLLAMA_TIMEOUT_MS = 30_000;

/** Local Gemma 4 through Ollama; the schema goes in `format` so the reply is constrained. */
export function createOllamaBackend(config: Config, client?: OllamaLike, timeoutMs = OLLAMA_TIMEOUT_MS): ModelBackend {
  let cached: OllamaLike | undefined = client;
  const get = async (): Promise<OllamaLike> => {
    if (cached) return cached;
    const { Ollama } = await import("ollama");
    cached = new Ollama({ host: config.ollamaHost }) as unknown as OllamaLike;
    return cached;
  };
  return {
    name: "ollama",
    primary: config.ollamaModel,
    fallback: config.ollamaFallbackModel,
    timeoutMs,
    async run(model, system, prompt, schema) {
      const res = await (await get()).chat({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        format: schema,
        stream: false,
        think: false,
        options: { temperature: 0 },
      });
      return res.message.content;
    },
    async ping() {
      try {
        await (await get()).list();
        return true;
      } catch {
        return false;
      }
    },
  };
}
