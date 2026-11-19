CREATE TABLE "analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"model" text NOT NULL,
	"input_path" text DEFAULT 'transcript' NOT NULL,
	"error" text,
	"summary" text,
	"raw_extraction" jsonb,
	"usage" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "analysis_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"analysis_id" uuid NOT NULL,
	"section" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"timestamp_seconds" real NOT NULL,
	"intermediate" text NOT NULL,
	"novice" text NOT NULL,
	"example" text NOT NULL,
	"example_from_video" boolean DEFAULT false NOT NULL,
	"speaker" text,
	"link" text,
	"standing" text,
	"standing_reason" text,
	"assessment_verdict" text,
	"assessment" text,
	"enriched_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "transcripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"language" text,
	"segments" jsonb NOT NULL,
	"word_count" integer,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analysis_items" ADD CONSTRAINT "analysis_items_analysis_id_analyses_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."analyses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analyses_source_id" ON "analyses" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "analysis_items_analysis_id" ON "analysis_items" USING btree ("analysis_id");--> statement-breakpoint
CREATE INDEX "analysis_items_section_name" ON "analysis_items" USING btree ("section","name");--> statement-breakpoint
CREATE UNIQUE INDEX "sources_kind_external_id" ON "sources" USING btree ("kind","external_id");