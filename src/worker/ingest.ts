// Analyses the newest videos of the channels Silly Goose follows
// (src/ingest/channels.ts). A video the site already has is left alone, so
// this is safe to run as often as wanted.
//   locally:     npx tsx src/worker/ingest.ts [--dry] [--each N] [channel name ...]
//   production:  node dist/worker/ingest.js [--dry] [--each N] [channel name ...]
// --dry: only says what it would queue. --each N: the newest N of each
// channel (default 1). Channel names narrow it to those channels.
// The worker does the analysing; this only queues it.
import { and, eq } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { sources } from "../db/schema.js";
import { getQueue } from "../db/queue.js";
import { CHANNELS } from "../ingest/channels.js";
import { latestVideos } from "../ingest/youtube.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const eachAt = args.indexOf("--each");
const each = eachAt >= 0 ? Math.max(1, Math.min(15, Number(args[eachAt + 1]) || 1)) : 1;
const names = args.filter((a, i) => !a.startsWith("--") && !(eachAt >= 0 && i === eachAt + 1)).map((n) => n.toLowerCase());
const channels = names.length ? CHANNELS.filter((c) => names.some((n) => c.name.toLowerCase().includes(n))) : CHANNELS;

let queued = 0;
let here = 0;
let failed = 0;
for (const channel of channels) {
  try {
    const videos = await latestVideos(channel.id, each);
    if (!videos.length) console.log(`[ingest] ${channel.name}: nothing new to take`);
    for (const video of videos) {
      const known = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, video.videoId)), columns: { publicId: true } });
      const when = video.published.toISOString().slice(0, 10);
      if (known) {
        here++;
        console.log(`[ingest] ${channel.name}: already here /a/${known.publicId} | ${when} | ${video.title}`);
        continue;
      }
      if (dry) {
        console.log(`[ingest] ${channel.name}: would queue ${video.videoId} | ${when} | ${video.title}`);
        continue;
      }
      const started = await findOrCreateAnalysis(video.videoId, { ours: true });
      if ("refused" in started) throw new Error(started.refused);
      queued++;
      console.log(`[ingest] ${channel.name}: queued ${video.videoId} | ${when} | ${video.title}`);
    }
  } catch (err) {
    failed++;
    console.warn(`[ingest] ${channel.name}: failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[ingest] done: ${channels.length} channels, ${queued} queued, ${here} already here, ${failed} failed${dry ? " (dry run: nothing queued)" : ""}`);
if (!dry) await (await getQueue()).stop();
await pool.end();
process.exit(0);
