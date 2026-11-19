import { GoogleGenAI } from "@google/genai";
import { config } from "../../config.js";
import { LlmError, type LlmProvider, type StructuredRequest, type StructuredResponse } from "./types.js";

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";
  private readonly ai: GoogleGenAI;

  constructor(readonly model = config.GEMINI_MODEL) {
    this.ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY, httpOptions: { timeout: 10 * 60_000 } });
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>> {
    let text: string;
    let usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
    try {
      const res = await this.ai.models.generateContent({
        model: this.model,
        contents: req.user,
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: req.jsonSchema,
          maxOutputTokens: req.maxOutputTokens ?? 65_536,
          temperature: 0.2,
        },
      });
      text = res.text ?? "";
      const u = res.usageMetadata;
      usage = {
        inputTokens: u?.promptTokenCount ?? 0,
        outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
        totalTokens: u?.totalTokenCount ?? 0,
      };
    } catch (err) {
      const status = (err as { status?: number }).status;
      const retryable = status === 429 || status === 503 || status === 504 || status === undefined;
      throw new LlmError(`Gemini request failed (${status ?? "network"}): ${(err as Error).message}`, retryable, err);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new LlmError("Gemini returned non-JSON output", true);
    }
    const result = req.schema.safeParse(parsed);
    if (!result.success) {
      throw new LlmError(`Gemini output failed schema validation: ${result.error.message}`, true);
    }
    return { data: result.data, usage, model: this.model, raw: text };
  }
}
