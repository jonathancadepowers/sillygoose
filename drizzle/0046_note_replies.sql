-- The model answers the editor's notes and review itself, through Anthropic's API, the moment he
-- sends (src/edition/replies.ts). What a reply is doing while he spoke last, the model that wrote
-- the review's reply and what it cost, and every call's cost, counted against the day's limit.
ALTER TABLE "edition_notes" ADD COLUMN "reply_state" text;--> statement-breakpoint
ALTER TABLE "edition_notes" ADD COLUMN "reply_attempt" text;--> statement-breakpoint
ALTER TABLE "edition_notes" ADD COLUMN "reply_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "edition_reviews" ADD COLUMN "reply_model" text;--> statement-breakpoint
ALTER TABLE "edition_reviews" ADD COLUMN "reply_cost_usd" real;--> statement-breakpoint
ALTER TABLE "edition_reviews" ADD COLUMN "reply_state" text;--> statement-breakpoint
ALTER TABLE "edition_reviews" ADD COLUMN "reply_attempt" text;--> statement-breakpoint
ALTER TABLE "edition_reviews" ADD COLUMN "reply_started_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "edition_reply_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition" text NOT NULL,
	"note" text,
	"model" text NOT NULL,
	"cost_usd" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "edition_reply_costs_created" ON "edition_reply_costs" USING btree ("created_at");
