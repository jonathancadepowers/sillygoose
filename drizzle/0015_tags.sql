CREATE TABLE "item_tags" (
	"item_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "item_tags_item_id_tag_id_pk" PRIMARY KEY("item_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_item_id_analysis_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."analysis_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_tags_tag_id" ON "item_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_key" ON "tags" USING btree ("key");--> statement-breakpoint
-- A starter vocabulary, so the first videos have tags to reuse and a style to copy.
INSERT INTO "tags" ("key", "name") VALUES
	('ai', 'ai'),
	('model', 'model'),
	('agent', 'agent'),
	('chatbot', 'chatbot'),
	('coding', 'coding'),
	('data', 'data'),
	('database', 'database'),
	('search', 'search'),
	('cloud', 'cloud'),
	('hardware', 'hardware'),
	('chip', 'chip'),
	('robotics', 'robotics'),
	('security', 'security'),
	('privacy', 'privacy'),
	('opensource', 'opensource'),
	('startup', 'startup'),
	('business', 'business'),
	('company', 'company'),
	('research', 'research'),
	('training', 'training'),
	('inference', 'inference'),
	('prompting', 'prompting'),
	('automation', 'automation'),
	('productivity', 'productivity'),
	('workflow', 'workflow'),
	('design', 'design'),
	('image', 'image'),
	('video', 'video'),
	('audio', 'audio'),
	('voice', 'voice'),
	('text', 'text'),
	('language', 'language'),
	('math', 'math'),
	('web', 'web'),
	('mobile', 'mobile'),
	('api', 'api'),
	('infrastructure', 'infrastructure'),
	('education', 'education'),
	('safety', 'safety'),
	('ethics', 'ethics'),
	('economics', 'economics'),
	('benchmark', 'benchmark')
ON CONFLICT DO NOTHING;
