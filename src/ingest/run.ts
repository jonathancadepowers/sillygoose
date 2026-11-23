import { and, count, desc, eq, notInArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { config } from "../config.js";
import { analyses, channels, sources } from "../db/schema.js";
import { CHANNELS, followedFrom, type Channel } from "./channels.js";
import { feedVideos, isShort } from "./youtube.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";

// One look at the followed channels. Every video in a channel's feed that was
// published since the channel was first followed, and that the site does not
// have, is queued for analysis. A video already here is left alone, so this
// can run as often as wanted. A followed video whose analysis failed (most
// often: its captions were not ready yet) is tried again, for two days.
export type IngestResult = { channels: number; queued: number; retried: number; here: number; shorts: number; held: number; failed: number };

const RETRY_FOR_MS = 48 * 3600 * 1000; // after publishing
const RETRY_GAP_MS = 2 * 3600 * 1000; // between tries
const MOST_TRIES = 6;

// The list in code is the list; the table mirrors it, for queries to join on.
export async function syncChannels(): Promise<void> {
  for (const c of CHANNELS) {
    const row = { youtubeId: c.id, name: c.name, handle: c.handle, beat: c.group, followedFrom: followedFrom(c), active: true };
    await db.insert(channels).values(row).onConflictDoUpdate({ target: channels.youtubeId, set: { name: row.name, handle: row.handle, beat: row.beat, followedFrom: row.followedFrom, active: true } });
  }
  await db
    .update(channels)
    .set({ active: false })
    .where(
      notInArray(
        channels.youtubeId,
        CHANNELS.map((c) => c.id),
      ),
    );
}

// `most`: how many new videos one look may queue in all (a brake: a mistake
// in a date, or a feed gone wrong, must not start a hundred analyses).
export async function ingestNewest(opts: { dry?: boolean; channels?: Channel[]; quiet?: boolean; most?: number } = {}): Promise<IngestResult> {
  const list = opts.channels ?? CHANNELS;
  const result: IngestResult = { channels: list.length, queued: 0, retried: 0, here: 0, shorts: 0, held: 0, failed: 0 };
  let room = opts.most ?? 30;
  if (!opts.dry) await syncChannels();
  for (const channel of list) {
    try {
      const { videos } = await feedVideos(channel.id, followedFrom(channel));
      // The oldest first, so that when there is not room for all, it is the newest that wait.
      for (const video of [...videos].reverse()) {
        const when = video.published.toISOString().slice(0, 10);
        const known = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, video.videoId)), columns: { id: true, publicId: true, channelId: true, publishedAt: true, durationSeconds: true } });
        if (known) {
          // The feed is the best word on whose it is and when it came out: fill in what is missing.
          if (!opts.dry && (!known.channelId || !known.publishedAt || known.publishedAt.getTime() !== video.published.getTime())) {
            await db.update(sources).set({ channelId: channel.id, publishedAt: video.published }).where(eq(sources.id, known.id));
          }
          const latest = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, known.id), orderBy: desc(analyses.createdAt), columns: { status: true, createdAt: true, error: true } });
          const [{ n: tries } = { n: 0 }] = await db.select({ n: count() }).from(analyses).where(eq(analyses.sourceId, known.id));
          // A video over the length limit is skipped as a rule, not tried again.
          const tooLong = (known.durationSeconds ?? 0) > config.MAX_VIDEO_SECONDS;
          const again =
            !tooLong &&
            latest?.status === "failed" && Date.now() - video.published.getTime() < RETRY_FOR_MS && Date.now() - latest.createdAt.getTime() > RETRY_GAP_MS && tries < MOST_TRIES;
          if (!again) {
            result.here++;
            if (!opts.quiet) console.log(`[ingest] ${channel.name}: already here /a/${known.publicId}${latest?.status === "failed" ? " (failed)" : ""} | ${when} | ${video.title}`);
            continue;
          }
          if (opts.dry) {
            console.log(`[ingest] ${channel.name}: would try again ${video.videoId} | ${when} | ${video.title}`);
            continue;
          }
          const started = await findOrCreateAnalysis(video.videoId, { ours: true });
          if ("refused" in started) throw new Error(started.refused);
          result.retried++;
          console.log(`[ingest] ${channel.name}: trying again (${latest?.error?.slice(0, 60) ?? "failed"}) ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        const short = await isShort(video.videoId);
        if (short !== false) {
          // A Short, or YouTube would not say: not taken (the next look asks again).
          result.shorts++;
          if (short === null) console.warn(`[ingest] ${channel.name}: could not tell whether ${video.videoId} is a Short; left for the next look`);
          continue;
        }
        if (room <= 0) {
          result.held++;
          if (!opts.quiet) console.log(`[ingest] ${channel.name}: held for the next look ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        room--;
        if (opts.dry) {
          console.log(`[ingest] ${channel.name}: would queue ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        const started = await findOrCreateAnalysis(video.videoId, { ours: true, channelId: channel.id, publishedAt: video.published });
        if ("refused" in started) throw new Error(started.refused);
        result.queued++;
        console.log(`[ingest] ${channel.name}: queued ${video.videoId} | ${when} | ${video.title}`);
      }
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: null }).where(eq(channels.youtubeId, channel.id));
    } catch (err) {
      result.failed++;
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[ingest] ${channel.name}: failed: ${message}`);
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: message.slice(0, 300) }).where(eq(channels.youtubeId, channel.id)).catch(() => undefined);
    }
  }
  return result;
}
void sql;
