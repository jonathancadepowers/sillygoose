-- Tags are no longer copied from one video to the next (a wrong first tag spread to every video
-- after). Cleared, to be given afresh by tag-backfill.
DELETE FROM item_tags;
