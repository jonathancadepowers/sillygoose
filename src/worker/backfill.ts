// Queues the videos of a window the site was not yet following: a list made
// beforehand (content/backfill/<edition>.json: every video the followed
// channels published in the window, with its channel and when it came out),
// since a channel's feed only reaches back fifteen videos. A video already
// here is left alone, except that its channel and date are filled in when
// they are missing, so that a report counts it. Safe to run again.
// A video under two minutes is passed over, as the regular look does
// (src/ingest/length.ts), and one whose length cannot be learned is left for
// the next run while it is under six hours old, and taken after.
//   locally:     npx tsx src/worker/backfill.ts <file> [--dry] [--most N]
//   production:  node dist/worker/backfill.js <file> [--dry] [--most N]
// --dry: only says what it would do. --most N: queue at most N (default 25).
// The worker does the analysing; this only queues it.
import { readFileSync } from "node:fs";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "../db/client.js";
import { config } from "../config.js";
import { getQueue } from "../db/queue.js";
import { analyses, sources } from "../db/schema.js";
import { loadFollowed } from "../ingest/followed.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";
import { holdsForLength, tooShort, videoLength } from "../ingest/length.js";
import { askedByPerson, lengthService } from "../ingest/run.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const mostAt = args.indexOf("--most");
let room = mostAt >= 0 ? Math.max(0, Math.min(200, Number(args[mostAt + 1]) || 0)) : 25;
const file = args.find((a, i) => !a.startsWith("--") && !(mostAt >= 0 && i === mostAt + 1));
if (!file) {
  console.error("Say which list: content/backfill/<edition>.json");
  process.exit(1);
}
const List = z.object({ videos: z.array(z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{11}$/), channelId: z.string(), published: z.string(), title: z.string(), skip: z.string().optional() })) });
const list = List.parse(JSON.parse(readFileSync(file, "utf8")));
const followed = new Set((await loadFollowed()).map((c) => c.id));
const service = lengthService();

const n = { here: 0, filled: 0, running: 0, queued: 0, again: 0, held: 0, skipped: 0, brief: 0, unknown: 0 };
for (const v of list.videos) {
  if (v.skip || !followed.has(v.channelId)) {
    n.skipped++;
    continue;
  }
  const published = new Date(v.published);
  const known = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, v.id)), columns: { id: true, channelId: true, publishedAt: true, durationSeconds: true } });
  let failed = false;
  let byPerson = false;
  let seconds: number | null = known?.durationSeconds && known.durationSeconds > 0 ? known.durationSeconds : null;
  if (known) {
    if (!known.channelId || !known.publishedAt) {
      n.filled++;
      if (!dry) await db.update(sources).set({ channelId: v.channelId, publishedAt: published }).where(eq(sources.id, known.id));
    }
    const latest = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, known.id), orderBy: desc(analyses.createdAt), columns: { status: true } });
    if (latest?.status === "complete") {
      n.here++;
      continue;
    }
    if (latest && latest.status !== "failed") {
      n.running++;
      continue;
    }
    // Over the length limit: skipped as a rule, not tried again.
    if ((known.durationSeconds ?? 0) > config.MAX_VIDEO_SECONDS) {
      n.skipped++;
      continue;
    }
    failed = !!latest;
    // A failed video a person asked for is tried again whatever its length.
    byPerson = failed && (await askedByPerson(known.id));
  }
  // Under two minutes: passed over. The length is learned before anything is spent on it, from
  // what is stored or else as the regular look learns it; when it cannot be, the video waits for
  // the next run while it is under six hours old, and is taken after.
  if (!byPerson) {
    if (seconds == null) {
      seconds = await videoLength(v.id, service);
      if (seconds == null && holdsForLength(published)) {
        n.unknown++;
        console.log(`[backfill] left for the next run (its length could not be learned) ${v.id} | ${v.published.slice(0, 10)} | ${v.title}`);
        continue;
      }
      if (seconds != null && known && !dry) await db.update(sources).set({ durationSeconds: seconds }).where(eq(sources.id, known.id));
    }
    if (tooShort(seconds)) {
      n.brief++;
      console.log(`[backfill] under two minutes, passed over ${v.id} | ${v.published.slice(0, 10)} | ${v.title}`);
      continue;
    }
  }
  if (room <= 0) {
    n.held++;
    continue;
  }
  room--;
  if (failed) n.again++;
  else n.queued++;
  console.log(`[backfill] ${dry ? "would queue" : "queued"}${failed ? " (failed before)" : ""} ${v.id} | ${v.published.slice(0, 10)} | ${v.title}`);
  if (dry) continue;
  const started = await findOrCreateAnalysis(v.id, { ours: true, channelId: v.channelId, publishedAt: published, durationSeconds: seconds });
  if ("refused" in started) throw new Error(started.refused);
}
console.log(`[backfill] ${list.videos.length} listed: ${n.here} already here, ${n.running} being analysed, ${n.queued} queued, ${n.again} tried again, ${n.held} held for the next run, ${n.skipped} skipped, ${n.brief} under two minutes passed over, ${n.unknown} left for the next run (length not known), ${n.filled} had their channel and date filled in${dry ? " (dry run: nothing changed)" : ""}`);
if (!dry) await (await getQueue()).stop();
await pool.end();
process.exit(0);
