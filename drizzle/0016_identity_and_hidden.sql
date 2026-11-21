CREATE TABLE "hidden_entities" (
	"user_id" uuid NOT NULL,
	"entity_id" uuid NOT NULL,
	"item_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hidden_entities_user_id_entity_id_pk" PRIMARY KEY("user_id","entity_id")
);
--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "embedding" real[];--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "same_as" uuid;--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "matched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hidden_entities" ADD CONSTRAINT "hidden_entities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hidden_entities" ADD CONSTRAINT "hidden_entities_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hidden_entities" ADD CONSTRAINT "hidden_entities_item_id_analysis_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."analysis_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entities_same_as" ON "entities" USING btree ("same_as");