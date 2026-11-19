import { config } from "../../config.js";
import { GeminiProvider } from "./gemini.js";
import type { LlmProvider } from "./types.js";

export * from "./types.js";

export function getLlmProvider(): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case "gemini":
      return new GeminiProvider();
    default:
      throw new Error(`Unknown LLM_PROVIDER: ${config.LLM_PROVIDER}`);
  }
}
