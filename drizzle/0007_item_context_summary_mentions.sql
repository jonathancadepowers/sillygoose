ALTER TABLE "analysis_items" ALTER COLUMN "intermediate" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "analysis_items" ALTER COLUMN "example" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "summary_mentions" jsonb DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "analysis_items" ADD COLUMN "context" text;