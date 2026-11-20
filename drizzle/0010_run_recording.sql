ALTER TABLE "analyses" ADD COLUMN "marks" jsonb;--> statement-breakpoint
ALTER TABLE "analysis_items" ADD COLUMN "created_at" timestamp with time zone;