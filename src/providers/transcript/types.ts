import type { TranscriptSegment } from "../../db/schema.js";

export type TranscriptFailureReason =
  | "no_transcript" // video exists but has no captions
  | "not_found" // video missing or private
  | "forbidden" // members-only, age-restricted, login required
  | "rate_limited"
  | "provider_error";

export class TranscriptError extends Error {
  constructor(
    public readonly reason: TranscriptFailureReason,
    message: string,
    public readonly retryable = reason === "rate_limited" || reason === "provider_error",
  ) {
    super(message);
    this.name = "TranscriptError";
  }
}

export type TranscriptResult = {
  provider: string;
  language: string | null;
  segments: TranscriptSegment[]; // start and duration in seconds
};

export type VideoMetadata = {
  title: string | null;
  channelName: string | null;
  durationSeconds: number | null;
  raw?: Record<string, unknown>;
};

// Every transcript source implements this. The pipeline never imports a
// concrete provider; it asks getTranscriptProvider() for the configured one.
export interface TranscriptProvider {
  readonly name: string;
  fetchTranscript(videoId: string, opts?: { preferredLang?: string }): Promise<TranscriptResult>;
  fetchMetadata(videoId: string): Promise<VideoMetadata>;
}
