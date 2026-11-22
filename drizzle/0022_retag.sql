-- The tagging rule changed (one tag, rarely a second): old tags are cleared and given again
-- by `node dist/worker/tag-backfill.js`, so that carried-over tags follow the new rule.
DELETE FROM item_tags;
