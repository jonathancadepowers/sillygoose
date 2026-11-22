import type { ZodType } from "zod";

export type LlmUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  searchQueries: number; // web searches the model ran (billed separately when grounded)
  webSearches?: number; // plain web searches we ran ourselves (providers/search)
};

export type LlmSource = { url: string; title: string | null };

export type StructuredRequest<T> = {
  system: string;
  user: string;
  schema: ZodType<T>; // validates the parsed output
  jsonSchema: Record<string, unknown>; // sent to the model as the response format
  maxOutputTokens?: number;
  // When true the model may run web searches and the response carries the
  // pages it used. Off for extraction (transcript only), on for enrichment.
  grounding?: boolean;
  // How hard the model thinks before it starts writing. "low" starts at once
  // (seconds sooner) and is a little less thorough. Unset: the model's default.
  thinking?: Thinking;
};

export type Thinking = "low" | "medium" | "high";

// A JSON answer handed over piece by piece as the model writes it. The
// caller checks the content itself (see analysis/streamJson.ts).
export type StreamRequest = {
  system: string;
  user: string;
  jsonSchema: Record<string, unknown>;
  maxOutputTokens?: number;
  thinking?: Thinking;
};
export type StreamResponse = { text: string; usage: LlmUsage; model: string };

export type StructuredResponse<T> = {
  data: T;
  usage: LlmUsage;
  model: string;
  raw: string;
  sources: LlmSource[]; // empty unless grounding was on
};

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "LlmError";
  }
  // What the failed call cost all the same: an answer that arrived and could
  // not be used is still paid for.
  usage?: LlmUsage;
}

// Every model vendor implements this one method. Model choice is config.
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>>;
  streamJson(req: StreamRequest, onPiece: (piece: string) => void): Promise<StreamResponse>;
  // Each text as a list of numbers; texts that mean the same come out close
  // together. In the order given.
  embed(texts: string[]): Promise<number[][]>;
}
