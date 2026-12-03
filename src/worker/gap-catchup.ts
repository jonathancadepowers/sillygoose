// Once, when lengths began to be learned from the transcript service (src/ingest/length.ts): brings
// in the followed channels' videos the site missed from noon Chicago on 2 Dec 2026, when the
// transcript service turned every request away for an afternoon and, that evening, the two-minute
// rule began leaving every new video for the next look because YouTube would not tell the server
// how long it was. Those are every video a look has named since then (/admin/checks), and every
// followed video whose analysis has failed since then. Each goes through the regular look's rules
// (src/ingest/run.ts): a Short, or one under two minutes, is still passed over, and one already
// here or being analysed is left alone; but a failed one is tried again even past its two days or
// its six tries. Safe to run again.
//   locally:     npx tsx src/worker/gap-catchup.ts [--dry] [--most N]
//   production:  node dist/worker/gap-catchup.js [--dry] [--most N]
// --dry: only says what it would do. --most N: queue at most N (default 30).
// The worker does the analysing; this only queues it.
import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { getQueue } from "../db/queue.js";
import { analyses, ingestChecks, sources } from "../db/schema.js";
import { loadFollowed } from "../ingest/followed.js";
import { recordCheck } from "../ingest/checks.js";
import { considerVideo, newLook } from "../ingest/run.js";
import { gapVideos, GAP_BEGAN } from "../ingest/gap.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const mostAt = args.indexOf("--most");
const most = mostAt >= 0 ? Math.max(0, Math.min(200, Number(args[mostAt + 1]) || 0)) : 30;

const followed = await loadFollowed();
const checks = await db.select({ events: ingestChecks.events }).from(ingestChecks).where(gte(ingestChecks.startedAt, GAP_BEGAN));
// The videos of a channel whose newest analysis failed, and failed since the gap began (only the
// followed channels' are kept: src/ingest/gap.ts).
const newest = await db
  .selectDistinctOn([analyses.sourceId], { videoId: sources.externalId, channelId: sources.channelId, publishedAt: sources.publishedAt, title: sources.title, status: analyses.status, at: analyses.createdAt })
  .from(analyses)
  .innerJoin(sources, eq(sources.id, analyses.sourceId))
  .where(and(eq(sources.kind, "youtube"), isNotNull(sources.channelId)))
  .orderBy(analyses.sourceId, desc(analyses.createdAt));
const failed = newest.filter((r) => r.status === "failed" && r.at >= GAP_BEGAN);

const videos = gapVideos(followed, checks.flatMap((c) => c.events), failed);
console.log(`[catch-up] ${videos.length} videos since ${GAP_BEGAN.toISOString()}: ${checks.length} looks, ${failed.length} failed analyses`);

const startedAt = new Date();
const look = newLook({ dry, most, channels: new Set(videos.map((v) => v.channel.id)).size, limits: false });
for (const { channel, video } of videos) {
  try {
    await considerVideo(channel, video, look);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    look.result.failed++;
    look.result.events.push({ what: "failed", channel: channel.name, videoId: video.videoId, title: video.title, error: message.slice(0, 300) });
    console.warn(`[catch-up] ${channel.name}: ${video.videoId} failed: ${message}`);
  }
}
const r = look.result;
// Recorded as a look run by hand (/admin/checks), unless it was only a dry run.
if (!dry) await recordCheck("manual", startedAt, r);
console.log(`[catch-up] done: ${r.queued} queued, ${r.retried} tried again, ${r.here} already here, ${r.shorts} Shorts passed over, ${r.brief ?? 0} under two minutes passed over, ${r.held} held for the next run, ${r.events.filter((e) => e.what === "unknown" || e.what === "unsure").length} left for the next look, ${r.failed} failed${dry ? " (dry run: nothing queued)" : ""}`);
if (!dry) await (await getQueue()).stop();
await pool.end();
process.exit(0);
