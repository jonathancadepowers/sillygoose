CREATE TABLE "share_moments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"item_id" uuid,
	"section" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"seconds" real NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shares" ADD COLUMN "kind" text DEFAULT 'insight' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_moments" ADD CONSTRAINT "share_moments_share_id_shares_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."shares"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_moments" ADD CONSTRAINT "share_moments_item_id_analysis_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."analysis_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "share_moments_share_position" ON "share_moments" USING btree ("share_id","position");