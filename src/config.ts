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
  // Turns a line of text into numbers that sit close together when two lines
  // mean the same (see analysis/identity.ts).
  EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  ENRICHMENT_CONCURRENCY: z.coerce.number().int().positive().default(8),
  // How many videos the worker analyses, and web-checks, at the same time.
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(3),
  ENTITY_REFRESH_DAYS: z.coerce.number().int().positive().default(30),

  // The report (Field Notes) is written by a Claude model, through Anthropic's API, when the job
  // is run (src/worker/edition-write.ts), and the same model answers the editor's notes and review
  // on it the moment he sends them (src/edition/replies.ts). Empty: the job says so and writes
  // nothing, and every answer fails, saying so to him.
  ANTHROPIC_API_KEY: z.string().default(""),
  // The answers to his notes and review: the model that answers on an issue with no writer on
  // record (Issue 01), or whose writer can no longer be called; the most one reply may cost, in US
  // dollars; and the most all replies together may cost in 24 hours, past which his notes still
  // save but are not answered. Heroku config, so each can be changed without a deploy.
  REPLY_DEFAULT_MODEL: z.string().trim().min(1).default("claude-fable-5-2"),
  REPLY_MOST_USD: z.coerce.number().positive().default(0.25),
  REPLY_DAILY_USD: z.coerce.number().nonnegative().default(10),

  // Transcripts
  TRANSCRIPT_PROVIDER: z.enum(["supadata"]).default("supadata"),
  SUPADATA_API_KEY: z.string().default(""),

  // The followed channels (the list at /admin) are looked at this often,
  // in hours, for new videos to analyse, by the worker itself. 0: never. Unset:
  // every 3 hours in production, never elsewhere.
  INGEST_EVERY_HOURS: z.coerce.number().nonnegative().optional(),
  // How many new videos one look may queue in all: a brake, not a target.
  INGEST_MOST: z.coerce.number().int().nonnegative().default(30),

  // A plain web search for finding a tool's own site (Brave Search API).
  // Empty: the model's own, much dearer, web search is used instead.
  BRAVE_SEARCH_API_KEY: z.string().default(""),

  // The dev-only endpoints (re-running a web check) are open in development.
  // In production they are closed unless a password is set here, and then
  // they ask for it with HTTP Basic auth (user "dev").
  DEV_CONSOLE_PASSWORD: z.string().default(""),

  // Limits
  MAX_VIDEO_SECONDS: z.coerce.number().int().positive().default(3 * 60 * 60),
  // Anyone may send a link. These bound what that can cost: how many new
  // videos one visitor, and everyone together, may start in 24 hours (see
  // src/web/limits.ts). Videos analysed before are free and never counted.
  VISITOR_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(5),
  SITE_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(25),

  // Sign in with Google: the OAuth client's id. It is not a secret (it is in
  // every sign-in address), and sign-in here needs no client secret (see
  // src/web/auth/google.ts). The default is this site's own client, which
  // allows sillygoose.tv and localhost:3000, so nothing needs setting either
  // locally or on Heroku. Set it to an empty value to switch Google sign-in off.
  GOOGLE_CLIENT_ID: z.string().default("103899433287-2c5s9gnhlg8mg4vi2meio3u67cpmuu1q.apps.googleusercontent.com"),

  // Sign in with Apple: the Services ID registered for the site (again not a
  // secret, and again no key is kept: see src/web/auth/apple.ts). Apple
  // returns people only to https://sillygoose.tv, so it works on the live
  // site alone. The default is this site's own Services ID. Set it to an
  // empty value to switch Apple sign-in off.
  APPLE_CLIENT_ID: z.string().default("tv.sillygoose.web"),

  // Sign in by email: a one-time link, sent through Resend. With no key set,
  // a local copy prints the email to the server's log instead of sending it,
  // and the live site does not offer email sign-in at all.
  RESEND_API_KEY: z.string().default(""),
  EMAIL_FROM: z.string().default("Silly Goose <hi@sillygoose.tv>"),

  // The site's public address, and whether production refuses requests that
  // did not come through Cloudflare (see src/web/cloudflare.ts). Set
  // REQUIRE_CLOUDFLARE=false if the Cloudflare proxy is ever switched off.
  PUBLIC_ORIGIN: z.string().url().default("https://sillygoose.tv"),
  REQUIRE_CLOUDFLARE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});

export const config = schema.parse(process.env);
export const isProduction = config.NODE_ENV === "production";
