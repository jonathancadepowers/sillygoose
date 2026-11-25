CREATE TABLE "shuffle_seen" (
	"viewer" text NOT NULL,
	"item_id" uuid NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shuffle_seen_viewer_item_id_pk" PRIMARY KEY("viewer","item_id")
);
--> statement-breakpoint
ALTER TABLE "shuffle_seen" ADD CONSTRAINT "shuffle_seen_item_id_analysis_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."analysis_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shuffle_seen_viewer_seen" ON "shuffle_seen" USING btree ("viewer","seen_at");