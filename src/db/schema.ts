import {
  pgTable, text, timestamp, uuid, integer, jsonb, boolean, real, uniqueIndex, index,
} from "drizzle-orm/pg-core";

// A "source" is anything we can analyze. YouTube videos are the first kind;
// podcasts and articles can be added later without changing the tables below.
export const sources = pgTable(
  "sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(), // "youtube" | "podcast" | "article" ...
    externalId: text("external_id").notNull(), // YouTube video ID
    url: text("url").notNull(),
    title: text("title"),
    channelName: text("channel_name"),
    durationSeconds: integer("duration_seconds"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sources_kind_external_id").on(t.kind, t.externalId)],
);

export type TranscriptSegment = { start: number; duration: number; text: string };

// One cached transcript per source. Kept out of the public UI; used only as
// pipeline input.
export const transcripts = pgTable("transcripts", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // "supadata" ...
  language: text("language"),
  segments: jsonb("segments").$type<TranscriptSegment[]>().notNull(),
  wordCount: integer("word_count"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ANALYSIS_STATUSES = [
  "queued",
  "fetching_transcript",
  "extracting",
  "enriching",
  "complete",
  "failed",
] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];

// One analysis run over a source. A source can be re-analyzed (new model,
// refreshed enrichment), so this is one-to-many.
export const analyses = pgTable(
  "analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    status: text("status").$type<AnalysisStatus>().notNull().default("queued"),
    model: text("model").notNull(),
    inputPath: text("input_path").notNull().default("transcript"), // "transcript" | "video"
    error: text("error"),
    summary: text("summary"),
    rawExtraction: jsonb("raw_extraction").$type<unknown>(), // model output, for debugging
    usage: jsonb("usage").$type<Record<string, number>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("analyses_source_id").on(t.sourceId)],
);

export const ITEM_SECTIONS = ["tool", "term", "argument"] as const;
export type ItemSection = (typeof ITEM_SECTIONS)[number];

// One row per extracted item, across all analyses. This is the table that
// future trend reports query: "which tools were mentioned most this month".
export const analysisItems = pgTable(
  "analysis_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    section: text("section").$type<ItemSection>().notNull(),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    timestampSeconds: real("timestamp_seconds").notNull(),
    // What the video said (pass 1)
    intermediate: text("intermediate").notNull(),
    novice: text("novice").notNull(),
    example: text("example").notNull(),
    exampleFromVideo: boolean("example_from_video").notNull().default(false),
    speaker: text("speaker"),
    // What the model added from outside knowledge (pass 2, enrichment). Null until enriched.
    link: text("link"),
    standing: text("standing"),
    standingReason: text("standing_reason"),
    assessmentVerdict: text("assessment_verdict"),
    assessment: text("assessment"),
    enrichedAt: timestamp("enriched_at", { withTimezone: true }),
  },
  (t) => [
    index("analysis_items_analysis_id").on(t.analysisId),
    index("analysis_items_section_name").on(t.section, t.name),
  ],
);
