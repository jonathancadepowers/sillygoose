import type { ZodType } from "zod";

export type LlmUsage = { inputTokens: number; outputTokens: number; totalTokens: number };

export type StructuredRequest<T> = {
  system: string;
  user: string;
  schema: ZodType<T>; // validates the parsed output
  jsonSchema: Record<string, unknown>; // sent to the model as the response format
  maxOutputTokens?: number;
};

export type StructuredResponse<T> = { data: T; usage: LlmUsage; model: string; raw: string };

export class LlmError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

// Every model vendor implements this one method. Model choice is config.
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>>;
}
