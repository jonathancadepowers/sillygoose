import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { config } from "../config.js";
import { analyses, channels, sources, type CheckCounts, type CheckEvent } from "../db/schema.js";
import { loadFollowed, type Followed } from "./followed.js";
import { feedVideos, isShort } from "./youtube.js";
import { newVideoVerdict, tooShort, videoLength } from "./length.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";

// One look at the followed channels. Every video in a channel's feed that was
// published since the channel was first followed, and that the site does not
// have, is queued for analysis. A video already here is left alone, so this
// can run as often as wanted. A followed video whose analysis failed (most
// often: its captions were not ready yet) is tried again, for two days.
// A video under two minutes is passed over (src/ingest/length.ts): its length
// is learned from YouTube before anything is spent on it, and when YouTube
// will not say, the video is left for the next look.
// `events`: what it did, a line each (kept with the check: src/ingest/checks.ts).
export type IngestResult = CheckCounts & { events: CheckEvent[] };

const RETRY_FOR_MS = 48 * 3600 * 1000; // after publishing
const RETRY_GAP_MS = 2 * 3600 * 1000; // between tries
const MOST_TRIES = 6;

// `most`: how many new videos one look may queue in all (a brake: a mistake
// in a date, or a feed gone wrong, must not start a hundred analyses).
// The channels looked at are the ones on the list at /admin (src/ingest/followed.ts), unless some are named.
export async function ingestNewest(opts: { dry?: boolean; channels?: Followed[]; quiet?: boolean; most?: number } = {}): Promise<IngestResult> {
  const list = opts.channels ?? (await loadFollowed());
  const result: IngestResult = { channels: list.length, queued: 0, retried: 0, here: 0, shorts: 0, brief: 0, held: 0, failed: 0, events: [] };
  let room = opts.most ?? 30;
  for (const channel of list) {
    try {
      const { videos } = await feedVideos(channel.id, channel.from);
      // The oldest first, so that when there is not room for all, it is the newest that wait.
      for (const video of [...videos].reverse()) {
        const when = video.published.toISOString().slice(0, 10);
        const said = (what: CheckEvent["what"]) => result.events.push({ what, channel: channel.name, videoId: video.videoId, title: video.title, published: video.published.toISOString() });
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
          let again =
            !tooLong &&
            latest?.status === "failed" && Date.now() - video.published.getTime() < RETRY_FOR_MS && Date.now() - latest.createdAt.getTime() > RETRY_GAP_MS && tries < MOST_TRIES;
          // So is one under two minutes that the site found itself. One a person asked for keeps its tries.
          if (again && !(await askedByPerson(known.id))) {
            let seconds = known.durationSeconds && known.durationSeconds > 0 ? known.durationSeconds : null;
            if (seconds == null) {
              seconds = await videoLength(video.videoId);
              if (seconds == null) {
                said("unknown");
                console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; left for the next look`);
                continue;
              }
              if (!opts.dry) await db.update(sources).set({ durationSeconds: seconds }).where(eq(sources.id, known.id));
            }
            if (tooShort(seconds)) again = false;
          }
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
          said("retried");
          console.log(`[ingest] ${channel.name}: trying again (${latest?.error?.slice(0, 60) ?? "failed"}) ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        const short = await isShort(video.videoId);
        // Its length, before anything is spent on it.
        const seconds = short === false ? await videoLength(video.videoId) : null;
        const verdict = newVideoVerdict(short, seconds);
        if (verdict === "short" || verdict === "unsure") {
          // A Short, or YouTube would not say: not taken (the next look asks again).
          result.shorts++;
          if (verdict === "unsure") said("unsure");
          if (verdict === "unsure") console.warn(`[ingest] ${channel.name}: could not tell whether ${video.videoId} is a Short; left for the next look`);
          continue;
        }
        if (verdict === "unknown") {
          // YouTube would not say how long it is: not taken, and not counted as skipped (the next look asks again).
          said("unknown");
          console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; left for the next look`);
          continue;
        }
        if (verdict === "brief") {
          // Under two minutes: passed over, and only counted. Nothing is stored, so a pasted link still takes it.
          result.brief = (result.brief ?? 0) + 1;
          if (!opts.quiet) console.log(`[ingest] ${channel.name}: under two minutes, passed over ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        if (room <= 0) {
          result.held++;
          said("held");
          if (!opts.quiet) console.log(`[ingest] ${channel.name}: held for the next look ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        room--;
        if (opts.dry) {
          console.log(`[ingest] ${channel.name}: would queue ${video.videoId} | ${when} | ${video.title}`);
          continue;
        }
        const started = await findOrCreateAnalysis(video.videoId, { ours: true, channelId: channel.id, publishedAt: video.published, durationSeconds: seconds });
        if ("refused" in started) throw new Error(started.refused);
        result.queued++;
        said("queued");
        console.log(`[ingest] ${channel.name}: queued ${video.videoId} | ${when} | ${video.title}`);
      }
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: null }).where(eq(channels.youtubeId, channel.id));
    } catch (err) {
      result.failed++;
      const message = err instanceof Error ? err.message : String(err);
      result.events.push({ what: "failed", channel: channel.name, error: message.slice(0, 300) });
      console.warn(`[ingest] ${channel.name}: failed: ${message}`);
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: message.slice(0, 300) }).where(eq(channels.youtubeId, channel.id)).catch(() => undefined);
    }
  }
  return result;
}

// Whether a person asked for some run of a video here (the site has recorded who asked since 20 Nov 2026).
export async function askedByPerson(sourceId: string): Promise<boolean> {
  return !!(await db.query.analyses.findFirst({ where: and(eq(analyses.sourceId, sourceId), isNotNull(analyses.requester)), columns: { id: true } }));
}
void sql;
