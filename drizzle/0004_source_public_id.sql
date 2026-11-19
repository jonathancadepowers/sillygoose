-- Hand-edited: existing rows need a value before the column can be NOT NULL.
ALTER TABLE "sources" ADD COLUMN "public_id" text;--> statement-breakpoint
-- Backfill existing sources with 8 random characters (hex digits other than
-- 0 and 1, which the app's ID alphabet leaves out as look-alikes).
UPDATE "sources" SET "public_id" = substr(translate(md5(random()::text || "id"::text) || md5(random()::text), '01', ''), 1, 8) WHERE "public_id" IS NULL;--> statement-breakpoint
ALTER TABLE "sources" ALTER COLUMN "public_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sources_public_id" ON "sources" USING btree ("public_id");
