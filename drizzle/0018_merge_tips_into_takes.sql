-- Tips become takes: the page's two sections are now one (Tips & Takes).
-- A tip keeps its row and goes after the takes its analysis already has.
UPDATE "analysis_items" i
SET "section" = 'argument',
    "position" = i."position" + (SELECT count(*) FROM "analysis_items" a WHERE a."analysis_id" = i."analysis_id" AND a."section" = 'argument')
WHERE i."section" = 'tip';
--> statement-breakpoint
-- A tip whose wording is also a take's: it keeps its row under another key,
-- and is marked as another name for that take where it can be.
UPDATE "entities" t
SET "key" = t."key" || ' (tip)',
    "same_as" = CASE
      WHEN t."same_as" IS NULL AND NOT EXISTS (SELECT 1 FROM "entities" x WHERE x."same_as" = t."id") THEN coalesce(a."same_as", a."id")
      ELSE t."same_as"
    END
FROM "entities" a
WHERE t."kind" = 'tip' AND a."kind" = 'argument' AND a."key" = t."key";
--> statement-breakpoint
-- Every other tip becomes a take, to be compared with the takes afresh.
UPDATE "entities" SET "kind" = 'argument', "matched_at" = NULL WHERE "kind" = 'tip';
