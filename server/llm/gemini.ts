import type { Config } from "../env";
import type { ModelBackend } from "./provider";

export interface GeminiLike {
  models: {
    generateContent(req: {
      model: string;
      contents: string;
      config: Record<string, unknown>;
    }): Promise<{ text?: string }>;
  };
}

export const GEMINI_TIMEOUT_MS = 15_000;

/**
 * Hosted Gemma 4 on the Gemini API (sandbox). Thinking stays at the lowest level; a model that rejects the thinking
 * setting gets one retry without it. The API key lives only here and in env.ts.
 */
export function createGeminiBackend(config: Config, client?: GeminiLike, timeoutMs = GEMINI_TIMEOUT_MS): ModelBackend {
  let cached: GeminiLike | undefined = client;
  const get = async (): Promise<GeminiLike> => {
    if (cached) return cached;
    const { GoogleGenAI } = await import("@google/genai");
    cached = new GoogleGenAI({ apiKey: config.geminiApiKey as string }) as unknown as GeminiLike;
    return cached;
  };
  return {
    name: "gemini",
    primary: config.geminiModel,
    fallback: config.geminiFallbackModel,
    timeoutMs,
    async run(model, system, prompt, schema, signal) {
      const ai = await get();
      const base = {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature: 0,
        abortSignal: signal,
      };
      try {
        const res = await ai.models.generateContent({ model, contents: prompt, config: { ...base, thinkingConfig: { thinkingLevel: "MINIMAL" } } });
        return res.text ?? "";
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (!/thinking/i.test(msg)) throw e;
        const res = await ai.models.generateContent({ model, contents: prompt, config: base });
        return res.text ?? "";
      }
    },
  };
}
