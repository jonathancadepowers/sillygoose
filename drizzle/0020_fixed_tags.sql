-- Tags are now a small fixed set (src/analysis/tags.ts). The old ones, which
-- the model made up as it went, are cleared; analyses are tagged afresh by
-- src/worker/tag-backfill.ts.
DELETE FROM "item_tags";
--> statement-breakpoint
DELETE FROM "tags";
