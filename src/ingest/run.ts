import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { config } from "../config.js";
import { analyses, channels, sources, type CheckCounts, type CheckEvent } from "../db/schema.js";
import { getTranscriptProvider } from "../providers/transcript/index.js";
import { loadFollowed, type Followed } from "./followed.js";
import { feedVideos, isShort, type FeedVideo } from "./youtube.js";
import { mayRetry, newVideoVerdict, retryVerdict, videoLength, type LengthService } from "./length.js";
import { findOrCreateAnalysis } from "../web/routes/analyses.js";

// One look at the followed channels. Every video in a channel's feed that was
// published since the channel was first followed, and that the site does not
// have, is queued for analysis. A video already here is left alone, so this
// can run as often as wanted. A followed video whose analysis failed (most
// often: its captions were not ready yet) is tried again, for two days.
// A video under two minutes is passed over (src/ingest/length.ts): its length
// is learned before anything is spent on it, and when it cannot be, the video
// is left for the next look while it is under six hours old, and taken after.
// `events`: what it did, a line each (kept with the check: src/ingest/checks.ts).
export type IngestResult = CheckCounts & { events: CheckEvent[] };

// `most`: how many new videos one look may queue in all (a brake: a mistake
// in a date, or a feed gone wrong, must not start a hundred analyses).
// The channels looked at are the ones on the list at /admin (src/ingest/followed.ts), unless some are named.
export async function ingestNewest(opts: { dry?: boolean; channels?: Followed[]; quiet?: boolean; most?: number } = {}): Promise<IngestResult> {
  const list = opts.channels ?? (await loadFollowed());
  const look = newLook({ ...opts, channels: list.length, limits: true });
  for (const channel of list) {
    try {
      const { videos } = await feedVideos(channel.id, channel.from);
      // The oldest first, so that when there is not room for all, it is the newest that wait.
      for (const video of [...videos].reverse()) await considerVideo(channel, video, look);
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: null }).where(eq(channels.youtubeId, channel.id));
    } catch (err) {
      look.result.failed++;
      const message = err instanceof Error ? err.message : String(err);
      look.result.events.push({ what: "failed", channel: channel.name, error: message.slice(0, 300) });
      console.warn(`[ingest] ${channel.name}: failed: ${message}`);
      if (!opts.dry) await db.update(channels).set({ checkedAt: new Date(), lastError: message.slice(0, 300) }).where(eq(channels.youtubeId, channel.id)).catch(() => undefined);
    }
  }
  return look.result;
}

// What one look carries from video to video. `limits`: whether a failed video's retries keep to
// their limits (src/ingest/length.ts: mayRetry); only the one-time catch-up lifts them.
export type Look = { dry?: boolean; quiet?: boolean; limits: boolean; room: number; service: LengthService | null; result: IngestResult };
export function newLook(opts: { dry?: boolean; quiet?: boolean; most?: number; channels: number; limits: boolean }): Look {
  return {
    dry: opts.dry,
    quiet: opts.quiet,
    limits: opts.limits,
    room: opts.most ?? 30,
    service: lengthService(),
    result: { channels: opts.channels, queued: 0, retried: 0, here: 0, shorts: 0, brief: 0, held: 0, failed: 0, events: [] },
  };
}

// Where lengths are learned: the transcript service, when there is one (none without its key, as in development).
export function lengthService(): LengthService | null {
  try {
    return getTranscriptProvider();
  } catch {
    return null;
  }
}

// One video of a followed channel: queued when the site does not have it, tried again when its
// analysis failed, and otherwise left alone.
export async function considerVideo(channel: { id: string; name: string }, video: FeedVideo, look: Look): Promise<void> {
  const { result, dry, quiet } = look;
  const when = video.published.toISOString().slice(0, 10);
  const said = (what: CheckEvent["what"]) => result.events.push({ what, channel: channel.name, videoId: video.videoId, title: video.title, published: video.published.toISOString() });
  const known = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, video.videoId)), columns: { id: true, publicId: true, channelId: true, publishedAt: true, durationSeconds: true } });
  if (known) {
    // The feed is the best word on whose it is and when it came out: fill in what is missing.
    if (!dry && (!known.channelId || !known.publishedAt || known.publishedAt.getTime() !== video.published.getTime())) {
      await db.update(sources).set({ channelId: channel.id, publishedAt: video.published }).where(eq(sources.id, known.id));
    }
    const latest = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, known.id), orderBy: desc(analyses.createdAt), columns: { status: true, createdAt: true, error: true } });
    const [{ n: tries } = { n: 0 }] = await db.select({ n: count() }).from(analyses).where(eq(analyses.sourceId, known.id));
    // A video over the length limit is skipped as a rule, not tried again.
    const tooLong = (known.durationSeconds ?? 0) > config.MAX_VIDEO_SECONDS;
    let again = latest?.status === "failed" && mayRetry({ published: video.published, lastTry: latest.createdAt, tries, tooLong }, { limits: look.limits });
    // So is one under two minutes that the site found itself. One a person asked for keeps its tries.
    if (again && !(await askedByPerson(known.id))) {
      let seconds = known.durationSeconds && known.durationSeconds > 0 ? known.durationSeconds : null;
      if (seconds == null) {
        seconds = await videoLength(video.videoId, look.service);
        if (seconds != null && !dry) await db.update(sources).set({ durationSeconds: seconds }).where(eq(sources.id, known.id));
      }
      const verdict = retryVerdict(seconds, video.published);
      if (verdict === "unknown") {
        said("unknown");
        console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; left for the next look`);
        return;
      }
      if (verdict === "brief") again = false;
      else if (seconds == null) console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; six hours old, so tried again anyway`);
    }
    if (!again) {
      result.here++;
      if (!quiet) console.log(`[ingest] ${channel.name}: already here /a/${known.publicId}${latest?.status === "failed" ? " (failed)" : ""} | ${when} | ${video.title}`);
      return;
    }
    if (dry) {
      console.log(`[ingest] ${channel.name}: would try again ${video.videoId} | ${when} | ${video.title}`);
      return;
    }
    const started = await findOrCreateAnalysis(video.videoId, { ours: true });
    if ("refused" in started) throw new Error(started.refused);
    result.retried++;
    said("retried");
    console.log(`[ingest] ${channel.name}: trying again (${latest?.error?.slice(0, 60) ?? "failed"}) ${video.videoId} | ${when} | ${video.title}`);
    return;
  }
  const short = await isShort(video.videoId);
  // Its length, before anything is spent on it.
  const seconds = short === false ? await videoLength(video.videoId, look.service) : null;
  const verdict = newVideoVerdict(short, seconds, video.published);
  if (verdict === "short" || verdict === "unsure") {
    // A Short, or YouTube would not say: not taken (the next look asks again).
    result.shorts++;
    if (verdict === "unsure") said("unsure");
    if (verdict === "unsure") console.warn(`[ingest] ${channel.name}: could not tell whether ${video.videoId} is a Short; left for the next look`);
    return;
  }
  if (verdict === "unknown") {
    // Its length could not be learned and it is under six hours old: not taken, and not counted as skipped (the next look asks again).
    said("unknown");
    console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; left for the next look`);
    return;
  }
  if (verdict === "brief") {
    // Under two minutes: passed over, and only counted. Nothing is stored, so a pasted link still takes it.
    result.brief = (result.brief ?? 0) + 1;
    if (!quiet) console.log(`[ingest] ${channel.name}: under two minutes, passed over ${video.videoId} | ${when} | ${video.title}`);
    return;
  }
  if (seconds == null) console.warn(`[ingest] ${channel.name}: could not learn how long ${video.videoId} is; six hours old, so taken anyway`);
  if (look.room <= 0) {
    result.held++;
    said("held");
    if (!quiet) console.log(`[ingest] ${channel.name}: held for the next look ${video.videoId} | ${when} | ${video.title}`);
    return;
  }
  look.room--;
  if (dry) {
    console.log(`[ingest] ${channel.name}: would queue ${video.videoId} | ${when} | ${video.title}`);
    return;
  }
  const started = await findOrCreateAnalysis(video.videoId, { ours: true, channelId: channel.id, publishedAt: video.published, durationSeconds: seconds });
  if ("refused" in started) throw new Error(started.refused);
  result.queued++;
  said("queued");
  console.log(`[ingest] ${channel.name}: queued ${video.videoId} | ${when} | ${video.title}`);
}

// Whether a person asked for some run of a video here (the site has recorded who asked since 20 Nov 2026).
export async function askedByPerson(sourceId: string): Promise<boolean> {
  return !!(await db.query.analyses.findFirst({ where: and(eq(analyses.sourceId, sourceId), isNotNull(analyses.requester)), columns: { id: true } }));
}
void sql;
