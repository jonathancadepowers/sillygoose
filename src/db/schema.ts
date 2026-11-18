import { pgTable, text, timestamp, uuid, integer, jsonb } from "drizzle-orm/pg-core";

// Foundation schema. A "source" is anything we can analyze; YouTube videos are
// the first kind. Analyses, items, and jobs will hang off sources in later
// migrations, which is what lets us query tools, terms, and arguments across
// many sources for trend reports.
export const sources = pgTable("sources", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(), // "youtube" for now; "podcast", "article" later
  externalId: text("external_id").notNull(), // e.g. the YouTube video ID
  url: text("url").notNull(),
  title: text("title"),
  channelName: text("channel_name"),
  durationSeconds: integer("duration_seconds"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
