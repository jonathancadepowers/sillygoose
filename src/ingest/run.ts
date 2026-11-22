import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { sources } from "../db/schema.js";
import { CHANNELS, type Channel } from "./channels.js";
import { latestVideos } from "./youtube.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";

// Queues the newest videos of the followed channels that the site does not
// have yet. A video already here is left alone, so this can run as often as
// wanted. Says what it did, a line a video.
export type IngestResult = { channels: number; queued: number; here: number; failed: number };

export async function ingestNewest(opts: { each?: number; dry?: boolean; channels?: Channel[]; quiet?: boolean } = {}): Promise<IngestResult> {
  const channels = opts.channels ?? CHANNELS;
  const result: IngestResult = { channels: channels.length, queued: 0, here: 0, failed: 0 };
  for (const channel of channels) {
    try {
      const videos = await latestVideos(channel.id, opts.each ?? 1);
      if (!videos.length && !opts.quiet) console.log(`[ingest] ${channel.name}: nothing new to take`);
      for (const video of videos) {
        const known = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, video.videoId)), columns: { publicId: true } });
        const when = video.published.toISOString().slice(0, 10);
        if (known) {
          result.here++;
          if (!opts.quiet) console.log(`[ingest] ${channel.name}: already here /a/${known.publicId} | ${when} | ${video.title}`);
          continue;
        }
        if (opts.dry) {
          console.log(`[ingest] ${channel.name}: would queue ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        const started = await findOrCreateAnalysis(video.videoId, { ours: true });
        if ("refused" in started) throw new Error(started.refused);
        result.queued++;
        console.log(`[ingest] ${channel.name}: queued ${video.videoId} | ${when} | ${video.title}`);
      }
    } catch (err) {
      result.failed++;
      console.warn(`[ingest] ${channel.name}: failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return result;
}
