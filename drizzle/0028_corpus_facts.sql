CREATE TABLE "channels" (
	"youtube_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"beat" text NOT NULL,
	"followed_from" timestamp with time zone NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"checked_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "pipeline_version" text;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "channel_id" text;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
-- What is already known of the videos here, from their stored details.
UPDATE "sources" SET "channel_id" = "metadata"->'channel'->>'id' WHERE "channel_id" IS NULL AND "metadata"->'channel'->>'id' IS NOT NULL;--> statement-breakpoint
UPDATE "sources" SET "published_at" = ("metadata"->>'uploadDate')::timestamptz WHERE "published_at" IS NULL AND "metadata"->>'uploadDate' ~ '^\d{4}-\d{2}-\d{2}';
