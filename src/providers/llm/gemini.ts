import { GoogleGenAI, type GenerateContentResponse } from "@google/genai";
import { config } from "../../config.js";
import { LlmError, type LlmProvider, type LlmSource, type LlmUsage, type StructuredRequest, type StructuredResponse } from "./types.js";


export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";
  private readonly ai: GoogleGenAI;

  constructor(readonly model = config.GEMINI_MODEL) {
    this.ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY, httpOptions: { timeout: 10 * 60_000 } });
  }

  async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>> {
    // Measured 2026-11: with a JSON schema attached, Gemini 3.8 Flash runs
    // the search tool in roughly 1 of 4 grounded calls; in free-text mode it
    // searches every time. So a grounded request is two calls: research in
    // prose with search on, then fill the schema from those notes with
    // search off. Sources come from the first call.
    if (req.grounding) return this.groundedTwoStep(req);
    const { text, usage, sources } = await this.call({
      system: req.system,
      user: req.user,
      json: req.jsonSchema,
      maxOutputTokens: req.maxOutputTokens,
    });
    return { data: this.parse(req, text), usage, model: this.model, raw: text, sources };
  }

  private async groundedTwoStep<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>> {
    const researchSystem = `${req.system}\n\nFor this step, write your findings as prose notes (not JSON). Include the exact URLs you found, with the page each one is.`;
    let research = await this.call({ system: researchSystem, user: req.user, grounding: true, maxOutputTokens: req.maxOutputTokens });
    if (!research.sources.length) {
      // The model occasionally answers from memory despite the instruction. One more try.
      const retry = await this.call({
        system: researchSystem,
        user: `${req.user}\n\nYou must use the search tool for this; answers from memory are not acceptable.`,
        grounding: true,
        maxOutputTokens: req.maxOutputTokens,
      });
      const usage = addAll(research.usage, retry.usage);
      research = retry.sources.length ? { ...retry, usage } : { ...research, usage };
    }
    const sourceList = research.sources.length
      ? research.sources.map((s) => `- ${s.url}${s.title ? ` (${s.title})` : ""}`).join("\n")
      : "- (the search returned no pages)";
    const fill = await this.call({
      system: `${req.system}\n\nYou already did the research. Fill the schema strictly from the research notes and source list below. Do not add anything the notes do not support. For any link field, use a URL from the notes or the source list; otherwise null.`,
      user: `${req.user}\n\n--- Research notes ---\n${research.text}\n\n--- Pages the search returned ---\n${sourceList}`,
      json: req.jsonSchema,
      maxOutputTokens: req.maxOutputTokens,
    });
    const usage: LlmUsage = {
      inputTokens: research.usage.inputTokens + fill.usage.inputTokens,
      outputTokens: research.usage.outputTokens + fill.usage.outputTokens,
      totalTokens: research.usage.totalTokens + fill.usage.totalTokens,
      searchQueries: research.usage.searchQueries,
    };
    return { data: this.parse(req, fill.text), usage, model: this.model, raw: fill.text, sources: research.sources };
  }

  private async call(opts: {
    system: string;
    user: string;
    json?: Record<string, unknown>;
    grounding?: boolean;
    maxOutputTokens?: number;
  }): Promise<{ text: string; usage: LlmUsage; sources: LlmSource[] }> {
    let res: GenerateContentResponse;
    try {
      res = await this.ai.models.generateContent({
        model: this.model,
        contents: opts.user,
        config: {
          systemInstruction: opts.system,
          maxOutputTokens: opts.maxOutputTokens ?? 65_536,
          temperature: 0.2,
          ...(opts.json ? { responseMimeType: "application/json", responseJsonSchema: opts.json } : {}),
          ...(opts.grounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });
    } catch (err) {
      const status = (err as { status?: number }).status;
      const retryable = status === 429 || status === 503 || status === 504 || status === undefined;
      throw new LlmError(`Gemini request failed (${status ?? "network"}): ${(err as Error).message}`, retryable, err);
    }
    const u = res.usageMetadata;
    const g = res.candidates?.[0]?.groundingMetadata;
    const sources: LlmSource[] = (g?.groundingChunks ?? [])
      .map((c) => c.web)
      .filter((w): w is NonNullable<typeof w> => !!w?.uri)
      .map((w) => ({ url: w.uri!, title: w.title ?? null }));
    // webSearchQueries is not always populated; if we got results, at least one billable query ran.
    const queries = Math.max(g?.webSearchQueries?.length ?? 0, sources.length ? 1 : 0);
    const usage: LlmUsage = {
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
      totalTokens: u?.totalTokenCount ?? 0,
      searchQueries: queries,
    };
    return { text: res.text ?? "", usage, sources };
  }

  private parse<T>(req: StructuredRequest<T>, text: string): T {
    let parsed: unknown;
    try {
      parsed = JSON.parse(stripFences(text));
    } catch {
      throw new LlmError("Gemini returned non-JSON output", true);
    }
    const result = req.schema.safeParse(parsed);
    if (!result.success) {
      throw new LlmError(`Gemini output failed schema validation: ${result.error.message}`, true);
    }
    return result.data;
  }
}

function addAll(a: LlmUsage, b: LlmUsage): LlmUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    searchQueries: a.searchQueries + b.searchQueries,
  };
}

// Responses occasionally arrive wrapped in a ```json fence.
function stripFences(s: string): string {
  const t = s.trim();
  const m = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  return m ? m[1]! : t;
}


