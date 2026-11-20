ALTER TABLE "analyses" ADD COLUMN "parts" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "check_done" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "check_total" integer DEFAULT 0 NOT NULL;