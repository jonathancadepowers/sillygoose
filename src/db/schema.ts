import {
  pgTable, text, timestamp, uuid, integer, jsonb, boolean, real, uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { newPublicId } from "./publicId.js";

// A "source" is anything we can analyze. YouTube videos are the first kind;
// podcasts and articles can be added later without changing the tables below.
export const sources = pgTable(
  "sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Short ID used in public URLs (/a/:publicId). Provider-neutral on purpose:
    // the URL does not reveal or depend on where the source came from.
    publicId: text("public_id").notNull().$defaultFn(newPublicId),
    kind: text("kind").notNull(), // "youtube" | "podcast" | "article" ...
    externalId: text("external_id").notNull(), // YouTube video ID
    url: text("url").notNull(),
    title: text("title"),
    channelName: text("channel_name"),
    durationSeconds: integer("duration_seconds"),
    // The channel it is on, by YouTube's own id for it (which a rename does not change), and
    // when it was published. Both from the channel's feed when the site found the video
    // itself, else from the video's details. A report's window goes by publishedAt.
    channelId: text("channel_id"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    // When the provider was last asked for this source's metadata (views and
    // likes drift, so page views refresh it about hourly). Null: never since
    // this column was added.
    metadataCheckedAt: timestamp("metadata_checked_at", { withTimezone: true }),
    // Whether the provider lets the source play inside our page. False: its
    // owner has turned embedding off, so the page links out instead. Null:
    // not known yet. Checked with the metadata.
    embeddable: boolean("embeddable"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sources_kind_external_id").on(t.kind, t.externalId), uniqueIndex("sources_public_id").on(t.publicId)],
);

export type TranscriptSegment = { start: number; duration: number; text: string };

// One cached transcript per source. Kept out of the public UI; used only as
// pipeline input.
// The channels the site follows: their new videos are analysed without anyone
// pasting a link, and they are what a report is drawn from. Kept at /admin
// (src/ingest/followed.ts); one taken off the list stays here, not `active`. A video belongs to the followed set when its
// channel is here and it was published on or after followedFrom: that is
// worked out, never stored, so it stays right whoever sent the video in first.
export const channels = pgTable("channels", {
  youtubeId: text("youtube_id").primaryKey(),
  name: text("name").notNull(),
  handle: text("handle").notNull(),
  beat: text("beat").notNull(), // news | builders | practical | depth | interviews
  followedFrom: timestamp("followed_from", { withTimezone: true }).notNull(),
  active: boolean("active").notNull().default(true),
  // The last look at its feed, and what went wrong if it failed.
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
    // Which set of prompts and rules made it (analysis/version.ts), so that a report can tell
    // whether its videos were all analysed the same way. Null on runs from before it was kept.
    pipelineVersion: text("pipeline_version"),
    inputPath: text("input_path").notNull().default("transcript"), // "transcript" | "video"
    error: text("error"),
    summary: text("summary"),
    // The people, organizations and products the summary names, so the page
    // can link them. Pass 2 fills in each one's entity (which carries the link).
    summaryMentions: jsonb("summary_mentions").$type<SummaryMention[]>().default([]),
    // The tl;dr box's "Only watch this video if…" line (src/analysis/watchIf.ts): who
    // the video is worth watching for, finishing that phrase. Null until written,
    // and on analyses made before 2026-12-02.
    watchIf: text("watch_if"),
    // Who the video is for, shown as chips in the tl;dr box (src/analysis/personas.ts):
    // the ids of up to three of the twelve personas in docs/personas.md, most fitting
    // first. Empty when the video is for none of them; null until chosen, when
    // choosing failed, and on analyses made before 2026-12-02.
    personas: text("personas").array(),
    // The video divided into named parts (src/analysis/chapters.ts): its maker's YouTube chapters
    // when the description has them, otherwise the model's. Null: none (a short video, a failed
    // call, or an analysis from before chapters were made).
    chapters: jsonb("chapters").$type<Chapter[]>(),
    rawExtraction: jsonb("raw_extraction").$type<unknown>(), // model output, for debugging
    usage: jsonb("usage").$type<Record<string, number>>().default({}),
    // Who asked for it: a keyed hash of the visitor's address, never the
    // address itself (see src/web/limits.ts). Used only to count how many new
    // analyses one visitor has started today. Null for older and local runs.
    requester: text("requester"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // Pass 2 (enrichment) runs as its own job after extraction completes, so
    // the breakdown is usable before the links arrive.
    enrichmentStatus: text("enrichment_status").$type<EnrichmentStatus>().notNull().default("pending"),
    enrichmentError: text("enrichment_error"),
    enrichmentUsage: jsonb("enrichment_usage").$type<Record<string, number>>().default({}),
    // How far each piece of the work has got, for the page's progress display.
    // `parts` is written by the analysis job; the two counters (web lookups
    // finished, and known so far) by the web check.
    parts: jsonb("parts").$type<AnalysisParts>().default({}),
    // When each stage of the run was reached, in milliseconds after the
    // analysis was asked for. Kept so that a finished run can be played back
    // on its page at the pace it really had (see src/web/replay.ts). Null on
    // runs made before this was recorded.
    marks: jsonb("marks").$type<AnalysisMarks>(),
    checkDone: integer("check_done").notNull().default(0),
    checkTotal: integer("check_total").notNull().default(0),
    enrichedAt: timestamp("enriched_at", { withTimezone: true }),
  },
  (t) => [index("analyses_source_id").on(t.sourceId)],
);

// A piece of an analysis and where it stands. A piece that is not listed has
// not started, or belongs to an analysis made before pieces were recorded.
// "sweep" is the second, slower pass that adds what the first pass missed.
export type PartState = "working" | "done" | "failed";
// title: the video's title was known. extracting: the transcript was read and
// the page could be shown. summary, tool, term, argument, tip: that piece was
// finished. sweep: the second look was finished.
export type AnalysisMarks = Partial<Record<"title" | "extracting" | "summary" | "tool" | "term" | "argument" | "sweep", number>>;
export type AnalysisParts = Partial<Record<"summary" | "tool" | "term" | "argument" | "sweep", PartState>>;

// One chapter: where it starts, in seconds from the start, and its title. It runs to the next one's start.
export type Chapter = { seconds: number; title: string };

export type SummaryMention = { text: string; kind: "person" | "organization" | "product"; entityId?: string | null };

export const ENRICHMENT_STATUSES = ["pending", "running", "complete", "failed"] as const;
export type EnrichmentStatus = (typeof ENRICHMENT_STATUSES)[number];

export type WebSource = { url: string; title: string | null };

// A tool, term or person as a thing in the world, shared across every
// analysis that mentions it. A take or a tip has one too: it is what lets a
// person hide "this, whatever it is called next time" (see
// src/analysis/identity.ts). `same_as` points at the entity this one was
// judged to be another name for; an entity with none is its own. Its link is looked up once here (with web
// grounding) and refreshed on a schedule, instead of once per mention.
// (link_kind, standing and standing_reason are no longer asked for: the page
// never showed them. The columns remain for rows written before that.)
export const entities = pgTable(
  "entities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").$type<EntityKind>().notNull(), // "tool" | "term" | "person" | "argument"
    key: text("key").notNull(), // normalized name, for matching
    name: text("name").notNull(), // display name, from the first mention
    link: text("link"), // verified reachable before it is stored
    linkKind: text("link_kind"), // "official" | "docs" | "reference"
    standing: text("standing"),
    standingReason: text("standing_reason"),
    sources: jsonb("sources").$type<WebSource[]>().default([]),
    enrichmentModel: text("enrichment_model"),
    enrichedAt: timestamp("enriched_at", { withTimezone: true }),
    enrichmentError: text("enrichment_error"),
    // Identity: a line on what it is (from its first mention), that line's
    // meaning as numbers, the entity it is another name for, and when it was
    // compared with the others (null: not yet).
    about: text("about"),
    embedding: real("embedding").array(),
    sameAs: uuid("same_as"),
    matchedAt: timestamp("matched_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("entities_kind_key").on(t.kind, t.key), index("entities_same_as").on(t.sameAs)],
);

export const ENTITY_KINDS = ["tool", "term", "person", "argument"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

// "argument" is the page's Tips & Takes: what the video says (opinions,
// predictions, advice), as against what it names. Tips were once a section
// of their own ("tip"); they were too like takes to keep apart.
export const TOOL_KINDS = ["product", "model", "company"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];
export const ITEM_ROLES = ["key", "mention", "sponsor"] as const;
export type ItemRole = (typeof ITEM_ROLES)[number];
export const ITEM_SECTIONS = ["tool", "term", "argument"] as const;
export type ItemSection = (typeof ITEM_SECTIONS)[number];

// The frontier labs whose models frontierModels.ts sets out.
export const FRONTIER_LABS = ["openai", "anthropic", "google"] as const;
export type FrontierLab = (typeof FRONTIER_LABS)[number];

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
    // What the video said (pass 1): a plain-words explanation, and the
    // setting in which the item came up.
    novice: text("novice").notNull(),
    context: text("context"), // null on rows written before it was asked for
    // What to search the web for to read more about it, in the model's words (null on older rows).
    search: text("search"),
    // How much it matters to the video: "key" (what the video is about), "mention" (named in
    // passing) or "sponsor" (there because it paid to be). Null on older rows.
    role: text("role").$type<ItemRole>(),
    // A tool that is a company or organization itself, not a product (null on older rows).
    company: boolean("company"),
    // What sort of thing a tool is: a product, an AI model (from any maker), or a company (null on older rows).
    kind: text("kind").$type<ToolKind>(),
    // No longer asked for (the page never showed them); kept for older rows.
    intermediate: text("intermediate"),
    example: text("example"),
    exampleFromVideo: boolean("example_from_video").notNull().default(false),
    speaker: text("speaker"),
    // Pass 2 (enrichment). Tools and terms point at a shared entity, which
    // carries the link.
    entityId: uuid("entity_id").references(() => entities.id, { onDelete: "set null" }),
    // For a tool that is an AI model from one of the frontier labs: which
    // lab. The page lists those apart from the other tools (Frontier models).
    lab: text("lab").$type<FrontierLab>(),
    // When the item was found, so a run can be played back. Null on rows
    // written before this was recorded.
    createdAt: timestamp("created_at", { withTimezone: true }),
  },
  (t) => [
    index("analysis_items_analysis_id").on(t.analysisId),
    index("analysis_items_section_name").on(t.section, t.name),
    index("analysis_items_entity_id").on(t.entityId),
  ],
);

// The site's tags: a small fixed set of big subjects, written by hand in
// src/analysis/tags.ts and made here from it. Every insight carries one to
// three, chosen by the model from that set. `key` is the tag with everything
// but letters and digits removed.
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tags_key").on(t.key)],
);

// Which tags an insight carries, in the order the model gave them.
export const itemTags = pgTable(
  "item_tags",
  {
    itemId: uuid("item_id").notNull().references(() => analysisItems.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id").notNull().references(() => tags.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.tagId] }), index("item_tags_tag_id").on(t.tagId)],
);

// People with an account. An account is an email address and nothing more:
// the username is that same address for now, kept as its own column so it
// can become something else later without touching sign-in.
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(), // lower case
    username: text("username").notNull(),
    // May open /admin and change the site's settings. Given by hand
    // (src/worker/make-admin.ts), never by anything on the site.
    isAdmin: boolean("is_admin").notNull().default(false),
    // When they put away the "early research preview" toast; it is not shown
    // to them again. Signed out, a session cookie does the same (sg_preview).
    previewShutAt: timestamp("preview_shut_at", { withTimezone: true }),
    // The name shown on the pages they share ("Curious Goose 4821", or their
    // own). Asked for the first time they share, never at sign-up; null until
    // then. The email address is never shown anywhere.
    displayName: text("display_name"),
    // Shuffle's filters as they last left them: which kinds, and how recent
    // (src/web/shuffle.ts). Null until they first change one.
    shufflePrefs: jsonb("shuffle_prefs").$type<{ kinds: string[]; range: string | null }>(),
    // Their public profile (/@<handle>, src/web/profile.ts): the address, made
    // from their name the first time they heart something, and a line about
    // themselves. Both null until then.
    handle: text("handle"),
    bio: text("bio"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email").on(t.email), uniqueIndex("users_username").on(t.username), uniqueIndex("users_handle").on(t.handle)],
);

// The list of things hidden for everyone (set at /admin, or from the eye on an
// insight by an administrator): hidden for every account when it goes on the
// list and for every account made after, though a person can show a thing
// again for themselves in their Notebook. An entry that is not `active` is kept
// on the list but given to nobody. `pushed_at`: when it was last hidden for
// the accounts that existed.
export const defaultHidden = pgTable("default_hidden", {
  entityId: uuid("entity_id").primaryKey().references(() => entities.id, { onDelete: "cascade" }),
  active: boolean("active").notNull().default(true),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// The ways a person can sign in. One user can have several (Google, Apple,
// email), each a row here; signing in a new way with an address that already
// has an account adds a row to that account instead of making a second one.
// `subject` is what the provider calls the person: Google's and Apple's own
// stable id for the account (an address can change; that id does not), or
// the address itself for email sign-in.
export const LOGIN_PROVIDERS = ["google", "apple", "email"] as const;
export type LoginProvider = (typeof LOGIN_PROVIDERS)[number];
export const userLogins = pgTable(
  "user_logins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").$type<LoginProvider>().notNull(),
    subject: text("subject").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_logins_provider_subject").on(t.provider, t.subject), index("user_logins_user_id").on(t.userId)],
);

// Signed-in browsers. The browser holds a random token in a cookie; only its
// hash is kept here, so the table alone cannot be used to sign in as anyone.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("sessions_token_hash").on(t.tokenHash), index("sessions_user_id").on(t.userId)],
);

// Sign-in links sent by email (see src/web/auth/emailLink.ts). The link
// carries a random token; only its hash is kept, so this table alone cannot
// be used to sign in. A link works once (`usedAt`) and for an hour.
// `network` is a keyed hash of the part of the internet the request came
// from, kept only to count how many links one network has asked for.
export const signInLinks = pgTable(
  "sign_in_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(), // lower case
    tokenHash: text("token_hash").notNull(),
    next: text("next").notNull().default("/"),
    network: text("network"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("sign_in_links_token_hash").on(t.tokenHash), index("sign_in_links_email_created").on(t.email, t.createdAt), index("sign_in_links_created").on(t.createdAt)],
);

// What a signed-in person has done with an insight (a row of an analysis):
// pinned it to come back to, or played the video from its moment.
// One row per person, insight and kind; "played" keeps the latest time.
// Together with source_views below, this is what their Notebook shows.
export const ITEM_MARK_KINDS = ["pin", "played"] as const;
export type ItemMarkKind = (typeof ITEM_MARK_KINDS)[number];
export const itemMarks = pgTable(
  "item_marks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").notNull().references(() => analysisItems.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ItemMarkKind>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("item_marks_user_item_kind").on(t.userId, t.itemId, t.kind), index("item_marks_user_created").on(t.userId, t.createdAt)],
);

// What a signed-in person has hidden: a thing, not a row, so that it stays
// hidden in every video under every name. `item_id` is the row they pressed
// Hide on, for showing it in their Notebook.
export const hiddenEntities = pgTable(
  "hidden_entities",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    entityId: uuid("entity_id").notNull().references(() => entities.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").references(() => analysisItems.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.entityId] })],
);

// The videos a signed-in person has opened: one row per person and video,
// with the first and the latest time.
export const sourceViews = pgTable(
  "source_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("source_views_user_source").on(t.userId, t.sourceId), index("source_views_user_last").on(t.userId, t.lastAt)],
);

// An editor's note on an edition of the report while it is being argued out:
// a phrase the editor took issue with and the exchange with the model that
// wrote the edition (see src/web/editionNotes.ts). Written from the report
// page by an administrator; the model's turns are written through Anthropic's
// API the moment he sends (src/edition/replies.ts). `key` is the note's short name in the
// page's address (#note-key); `place` is the paragraph (editions.ts: `where`).
// A turn of the model's records the model that wrote it and what it cost (`model`, `costUsd`),
// for the editor alone; answers written before that have neither.
// `replyState`, while the editor spoke last: "writing" (since `replyStartedAt`, as `replyAttempt`),
// "failed", or "limit" (the day's limit on replies was reached). Null: nothing is being written.
export type NoteTurn = { who: "editor" | "ai"; text: string; at?: string; fixes?: string[]; model?: string; costUsd?: number };
export const editionNotes = pgTable(
  "edition_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    edition: text("edition").notNull(),
    key: text("key").notNull(),
    place: text("place").notNull(),
    quote: text("quote").notNull(),
    turns: jsonb("turns").$type<NoteTurn[]>().notNull().default([]),
    replyState: text("reply_state"),
    replyAttempt: text("reply_attempt"),
    replyStartedAt: timestamp("reply_started_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("edition_notes_edition_key").on(t.edition, t.key)],
);

// The editor's review of an edition of the report: a few set questions answered once the
// edition has been read, on the report page, by an administrator; and the reply of the model
// that wrote the edition, written through Anthropic's API the moment he sends (src/edition/replies.ts).
// Both are shown to every reader at the foot of the report. `fixes`: what was put right in the
// editor's typing (shown to the editor only), as are `replyModel` and `replyCostUsd`. The reply's
// state while there is none is kept as a note's is (`replyState`...). One review an edition;
// answering again replaces it.
export type ReviewAnswer = { q: string; rating?: number; text: string };
export const editionReviews = pgTable("edition_reviews", {
  edition: text("edition").primaryKey(),
  answers: jsonb("answers").$type<ReviewAnswer[]>().notNull(),
  fixes: jsonb("fixes").$type<string[]>().notNull().default([]),
  reply: text("reply"),
  replyModel: text("reply_model"),
  replyCostUsd: real("reply_cost_usd"),
  replyState: text("reply_state"),
  replyAttempt: text("reply_attempt"),
  replyStartedAt: timestamp("reply_started_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// What each call for a reply to an editor's note or review cost (src/edition/replies.ts), counted
// against the day's limit (REPLY_DAILY_USD). Written as the call starts, at the most it may cost,
// and put right to what it did cost when the answer comes, so a call under way counts too.
// `note`: the note's key, or null for the review.
export const editionReplyCosts = pgTable(
  "edition_reply_costs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    edition: text("edition").notNull(),
    note: text("note"),
    model: text("model").notNull(),
    costUsd: real("cost_usd").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("edition_reply_costs_created").on(t.createdAt)],
);

// An issue of the report written by the job (src/worker/edition-write.ts), kept here so that it
// shows on the site with nothing to deploy. Issue 01 is a file in content/editions and is not
// here. `slug`: its address, /report/<slug>, which never changes. `content`: the issue as
// editions.ts reads it. A draft has no `number` and opens for an administrator alone; publishing
// gives it the next number and makes it public. `model`: the Claude model that wrote it.
export const editionRows = pgTable(
  "editions",
  {
    slug: text("slug").primaryKey(),
    status: text("status").notNull().default("draft"), // draft | published
    number: integer("number"),
    windowFrom: text("window_from").notNull(), // a day, 2026-11-20 (UTC)
    windowTo: text("window_to").notNull(),
    model: text("model").notNull(),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    costUsd: real("cost_usd"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("editions_number").on(t.number)],
);

// An attempt to write a draft of the report from /admin/drafts (src/web/editionJobs.ts), kept here
// so that every device sees it as it stands. `status`: writing (the worker has it), failed (`reason`
// says why; it stays until the editor removes it), or done (`slug`: the draft it made, which then
// shows as an ordinary draft). The partial index is what lets only one be written at a time.
export const editionJobs = pgTable(
  "edition_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    windowFrom: text("window_from").notNull(), // a day, 2026-11-20 (UTC)
    windowTo: text("window_to").notNull(),
    status: text("status").notNull().default("writing"), // writing | failed | done
    reason: text("reason"),
    slug: text("slug"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("edition_jobs_one_writing").on(t.status).where(sql`${t.status} = 'writing'`)],
);

// Each look at the followed channels for new videos (src/ingest/run.ts), every few hours or run
// by hand, and what it found and did, shown at /admin/checks. Kept for 14 days. `counts`: the
// totals of the look; `events`: each video it queued, tried again or held, and each channel it
// could not read. `error`: why the look as a whole failed, when it did. `unknown`: a video left for
// the next look because YouTube would not say how long it is. `brief`: how many videos under two
// minutes were passed over (src/ingest/length.ts); missing from looks made before that rule.
export type CheckEvent = { what: "queued" | "retried" | "held" | "unsure" | "unknown" | "failed"; channel: string; videoId?: string; title?: string; published?: string; error?: string };
export type CheckCounts = { channels: number; queued: number; retried: number; here: number; shorts: number; brief?: number; held: number; failed: number };
export const ingestChecks = pgTable("ingest_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  trigger: text("trigger").notNull(), // scheduled | manual
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
  counts: jsonb("counts").$type<CheckCounts | null>(),
  events: jsonb("events").$type<CheckEvent[]>().notNull().default([]),
  error: text("error"),
});

// An insight someone has shared: a page of its own at /s/<public_id>, with the
// video at that moment, the insight, and an optional note from the sharer.
// The insight's words and moment are copied in when it is shared, so the page
// still stands if the analysis is run again and its rows are replaced
// (`item_id` then goes to null). One share per person per insight. `views`:
// how often someone other than the sharer opened the page or its embed.
export const shares = pgTable(
  "shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    publicId: text("public_id").notNull().$defaultFn(newPublicId),
    // "insight": one insight, at its moment. "video": the whole video, with
    // exactly three moments picked from it (share_moments); its section,
    // title and description are then the first moment's and are not shown.
    kind: text("kind").$type<"insight" | "video">().notNull().default("insight"),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").references(() => analysisItems.id, { onDelete: "set null" }),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    section: text("section").$type<ItemSection>().notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    seconds: real("seconds").notNull(),
    // Where the video starts, when the sharer moved it; null: three seconds before `seconds`.
    startSeconds: integer("start_seconds"),
    // The words after the sharer's name at the top of the page, when they changed them for this share; null: the usual line.
    intro: text("intro"),
    note: text("note"),
    views: integer("views").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("shares_public_id").on(t.publicId), uniqueIndex("shares_user_item").on(t.userId, t.itemId), index("shares_user_created").on(t.userId, t.createdAt)],
);

// The three moments of a video share, in the video's order (position 1 to 3),
// each copied in when picked, like a single share's insight.
export const shareMoments = pgTable(
  "share_moments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shareId: uuid("share_id").notNull().references(() => shares.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    itemId: uuid("item_id").references(() => analysisItems.id, { onDelete: "set null" }),
    section: text("section").$type<ItemSection>().notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    seconds: real("seconds").notNull(),
  },
  (t) => [uniqueIndex("share_moments_share_position").on(t.shareId, t.position)],
);

// Shuffle (src/web/shuffle.ts): the insights each person has been shown, so
// nobody is shown the same one twice. `viewer` is an account's id, or for
// someone not signed in "v:" and the random id in their sg_shuffle cookie
// (moved over to the account when they sign in). Also what the picker reads
// to keep the next card from the same video and of a different kind.
export const shuffleSeen = pgTable(
  "shuffle_seen",
  {
    viewer: text("viewer").notNull(),
    itemId: uuid("item_id").notNull().references(() => analysisItems.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.viewer, t.itemId] }), index("shuffle_seen_viewer_seen").on(t.viewer, t.seenAt)],
);

// The Best Three Moments of an analysis (src/analysis/best.ts): three of its
// insights, in order, each with a short title and a line on why it is worth
// it, as the model wrote them. `scores`: the model's judgement of the pick
// (practical, impact 1-5, novelty 1-5), kept but not shown, to find weak trios.
// Only analyses made from 2026-11-25 on have them.
export const bestMoments = pgTable(
  "best_moments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    itemId: uuid("item_id").notNull().references(() => analysisItems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    why: text("why").notNull(),
    scores: jsonb("scores").$type<{ practical: boolean; impact: number; novelty: number }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("best_moments_analysis_position").on(t.analysisId, t.position)],
);

// What a person has hearted for their public profile (/@<handle>): an insight
// (`item_id`) or a whole video (`item_id` null). Hearting a video does not heart
// its insights. `note`: their optional comment, shown under it (280 at most).
export const profileItems = pgTable(
  "profile_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"insight" | "video">().notNull(),
    itemId: uuid("item_id").references(() => analysisItems.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("profile_items_user_item").on(t.userId, t.itemId).where(sql`${t.kind} = 'insight'`),
    uniqueIndex("profile_items_user_video").on(t.userId, t.sourceId).where(sql`${t.kind} = 'video'`),
    index("profile_items_user_created").on(t.userId, t.createdAt),
  ],
);
