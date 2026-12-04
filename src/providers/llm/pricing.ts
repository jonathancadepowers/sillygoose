import type { LlmUsage } from "./types.js";

// USD per 1M tokens. Keep in sync with the provider's price list; unknown
// models yield null so the UI can say "unknown" rather than guess.
// Gemini list prices as of 2026-11 (standard tier, prompts under 200k tokens).
// Google has announced these double on 2027-01-01.
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-3.8-flash-lite": { input: 0.2, output: 1.0 },
};

// Grounding with Google Search on Gemini 3+: $14 per 1,000 search queries
// after 5,000 free per month. We show list price and ignore the allowance.
const SEARCH_QUERY_USD = 14 / 1000;
// A plain web search of our own (Brave Search API): $5 per 1,000.
const WEB_SEARCH_USD = 5 / 1000;

export function estimateCostUsd(
  model: string | null | undefined,
  usage: Partial<LlmUsage> | null | undefined,
): number | null {
  if (!model || !usage) return null;
  const p = PRICES[model];
  if (!p || usage.inputTokens == null || usage.outputTokens == null) return null;
  const tokens = (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
  return tokens + (usage.searchQueries ?? 0) * SEARCH_QUERY_USD + (usage.webSearches ?? 0) * WEB_SEARCH_USD;
}

export function formatUsd(n: number): string {
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`;
}

// What a call that failed still cost (nothing, when it never got an answer).
export const spentBy = (err: unknown): Partial<LlmUsage> => (err as { usage?: LlmUsage } | null)?.usage ?? {};

export function addUsage(a: Partial<LlmUsage>, b: Partial<LlmUsage>): LlmUsage {
  return {
    inputTokens: (a.inputTokens ?? 0) + (b.inputTokens ?? 0),
    outputTokens: (a.outputTokens ?? 0) + (b.outputTokens ?? 0),
    totalTokens: (a.totalTokens ?? 0) + (b.totalTokens ?? 0),
    searchQueries: (a.searchQueries ?? 0) + (b.searchQueries ?? 0),
    webSearches: (a.webSearches ?? 0) + (b.webSearches ?? 0),
  };
}

// Anthropic's Claude models, which write the report (src/edition/write.ts). USD per 1M tokens,
// list prices as of 2026-11. A prompt read back from the cache costs a tenth of the input price,
// and writing it to the cache a quarter more than the input price. Unknown models yield null.
const CLAUDE_PRICES: Record<string, { input: number; output: number }> = {
  "claude-fable-5-2": { input: 8, output: 40 },
  "claude-mythos-5-2": { input: 8, output: 40 },
  "claude-fable-5-1": { input: 10, output: 50 },
  "claude-fable-5": { input: 10, output: 50 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-opus-4-7": { input: 5, output: 25 },
  "claude-opus-4-6": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};
export type ClaudeUsage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
export function claudeCostUsd(model: string, usage: ClaudeUsage): number | null {
  const p = CLAUDE_PRICES[model];
  if (!p) return null;
  const input = usage.input_tokens * p.input + (usage.cache_creation_input_tokens ?? 0) * p.input * 1.25 + (usage.cache_read_input_tokens ?? 0) * p.input * 0.1;
  return (input + usage.output_tokens * p.output) / 1_000_000;
}
