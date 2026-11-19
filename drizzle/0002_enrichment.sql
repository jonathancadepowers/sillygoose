CREATE TABLE "entities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"link" text,
	"link_kind" text,
	"standing" text,
	"standing_reason" text,
	"sources" jsonb DEFAULT '[]'::jsonb,
	"enrichment_model" text,
	"enriched_at" timestamp with time zone,
	"enrichment_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "enrichment_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "enrichment_error" text;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "enrichment_usage" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "analyses" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "analysis_items" ADD COLUMN "entity_id" uuid;--> statement-breakpoint
ALTER TABLE "analysis_items" ADD COLUMN "assessment_sources" jsonb DEFAULT '[]'::jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "entities_kind_key" ON "entities" USING btree ("kind","key");--> statement-breakpoint
ALTER TABLE "analysis_items" ADD CONSTRAINT "analysis_items_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analysis_items_entity_id" ON "analysis_items" USING btree ("entity_id");