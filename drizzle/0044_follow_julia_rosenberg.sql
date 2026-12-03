-- Julia Rosenberg (the "Show Me Your Stack" interviews) is followed, in Long-form interviews, from
-- 2 December 2026, so that her episode of that day is taken at the next look. Her name and handle
-- are as YouTube gives them. The list lives in the `channels` table (src/ingest/followed.ts), so
-- the change is made here, where every deploy's release step makes it once. Already on the list,
-- followed or taken off, she is the same one row, followed, with these values; no other row is touched.
INSERT INTO "channels" ("youtube_id", "name", "handle", "beat", "followed_from", "active")
VALUES ('UCiD7UzyF74XvSaAEc7IQEUg', 'Julia Rosenberg', 'julia-rosenberg', 'interviews', '2026-12-02T00:00:00Z', true)
ON CONFLICT ("youtube_id") DO UPDATE SET
  "name" = EXCLUDED."name",
  "handle" = EXCLUDED."handle",
  "beat" = EXCLUDED."beat",
  "followed_from" = EXCLUDED."followed_from",
  "active" = true;
