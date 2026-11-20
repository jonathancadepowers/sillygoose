import "dotenv/config";
import { z } from "zod";

// Every runtime setting passes through here so the rest of the code never
// reads process.env directly. Missing or malformed values fail at boot.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),

  // LLM
  LLM_PROVIDER: z.enum(["gemini"]).default("gemini"),
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_MODEL: z.string().default("gemini-3.8-flash"),
  // Pass 2 can run on a different model than extraction. Empty = same as GEMINI_MODEL.
  ENRICHMENT_MODEL: z.string().default(""),
  ENRICHMENT_CONCURRENCY: z.coerce.number().int().positive().default(3),
  ENTITY_REFRESH_DAYS: z.coerce.number().int().positive().default(30),

  // Transcripts
  TRANSCRIPT_PROVIDER: z.enum(["supadata"]).default("supadata"),
  SUPADATA_API_KEY: z.string().default(""),

  // The dev-only endpoints (re-running a web check) are open in development.
  // In production they are closed unless a password is set here, and then
  // they ask for it with HTTP Basic auth (user "dev").
  DEV_CONSOLE_PASSWORD: z.string().default(""),

  // Limits
  MAX_VIDEO_SECONDS: z.coerce.number().int().positive().default(3 * 60 * 60),
  // Anyone may send a link. This bounds what one visitor can cost: how many
  // new videos they may start in 24 hours (see src/web/limits.ts). Videos
  // analysed before are free and never counted.
  VISITOR_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(5),
});

export const config = schema.parse(process.env);
export const isProduction = config.NODE_ENV === "production";
