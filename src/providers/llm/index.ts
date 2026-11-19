import { config } from "../../config.js";
import { GeminiProvider } from "./gemini.js";
import type { LlmProvider } from "./types.js";

export * from "./types.js";

export function getLlmProvider(model = config.GEMINI_MODEL): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case "gemini":
      return new GeminiProvider(model);
    default:
      throw new Error(`Unknown LLM_PROVIDER: ${config.LLM_PROVIDER}`);
  }
}

// Pass 2 may run on a different (cheaper or stronger) model than pass 1.
export function getEnrichmentProvider(): LlmProvider {
  return getLlmProvider(config.ENRICHMENT_MODEL || config.GEMINI_MODEL);
}
