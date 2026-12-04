-- An attempt to write a draft of the report from /admin/drafts (src/web/editionJobs.ts), kept so
-- that every device sees it as it stands: being written, failed (and why), or done. The partial
-- index lets only one be written at a time.
CREATE TABLE "edition_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"window_from" text NOT NULL,
	"window_to" text NOT NULL,
	"status" text DEFAULT 'writing' NOT NULL,
	"reason" text,
	"slug" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "edition_jobs_one_writing" ON "edition_jobs" USING btree ("status") WHERE "edition_jobs"."status" = 'writing';
