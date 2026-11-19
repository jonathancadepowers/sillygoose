import { config } from "../../config.js";
import { SupadataProvider } from "./supadata.js";
import type { TranscriptProvider } from "./types.js";

export * from "./types.js";

// Chosen by TRANSCRIPT_PROVIDER so a second provider can be added and swapped
// in config without touching the pipeline.
export function getTranscriptProvider(): TranscriptProvider {
  switch (config.TRANSCRIPT_PROVIDER) {
    case "supadata":
      return new SupadataProvider();
    default:
      throw new Error(`Unknown TRANSCRIPT_PROVIDER: ${config.TRANSCRIPT_PROVIDER}`);
  }
}
