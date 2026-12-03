import { UA } from "./youtube.js";

// How long a video is, learned before anything is spent on it. A video the site
// finds for itself (a followed channel's new one, or one queued by the backfill) is passed over
// when it is shorter than two minutes: a teaser, a trailer or an announcement, whose breakdown
// would be thin. Exactly 2:00 is taken. A link a person pastes is analysed whatever its length.
export const MIN_VIDEO_SECONDS = 120;

export const tooShort = (seconds: number | null | undefined): boolean => seconds != null && seconds > 0 && seconds < MIN_VIDEO_SECONDS;

// A video's length in seconds from its watch page, or null when the page does not say. The
// player's own details are read first (they are the video's, not a suggested one's); the page's
// itemprop="duration" stands in when they are missing. 0 is what a live stream still going
// reports: not a length, so null.
export function parseLength(html: string, videoId: string): number | null {
  const at = html.indexOf(`"videoDetails":{"videoId":"${videoId}"`);
  const fromPlayer = at >= 0 ? html.slice(at, at + 4000).match(/"lengthSeconds":"(\d+)"/)?.[1] : undefined;
  if (fromPlayer != null) return Number(fromPlayer) > 0 ? Number(fromPlayer) : null;
  const iso = html.match(/<meta itemprop="duration" content="P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"/);
  if (!iso) return null;
  const [, d, h, m, s] = iso.map((n) => Number(n ?? 0));
  const seconds = d! * 86400 + h! * 3600 + m! * 60 + s!;
  return seconds > 0 ? seconds : null;
}

// How long a video whose length could not be learned is held back: while it is younger than this
// (two looks), it waits for the next look; after that it is taken anyway. A teaser slipping in is a
// smaller harm than a library that stands still because no length can be had.
export const HOLD_UNKNOWN_MS = 6 * 3600 * 1000;
export const holdsForLength = (published: Date, now = Date.now()): boolean => now - published.getTime() < HOLD_UNKNOWN_MS;

// A video's length, from the transcript service first: it answers from the site's server, where
// YouTube answers the watch page with "Sign in to confirm you're not a bot" and no length. The
// watch page stands in when the service cannot say (or there is none, as in development). Null
// when neither will say: the caller holds the video for a while rather than guess (holdsForLength).
export type LengthService = { fetchMetadata(videoId: string): Promise<{ durationSeconds: number | null }> };
export async function videoLength(videoId: string, service: LengthService | null): Promise<number | null> {
  if (service) {
    try {
      const seconds = (await service.fetchMetadata(videoId)).durationSeconds;
      if (seconds != null && seconds > 0) return seconds;
    } catch (err) {
      console.warn(`[ingest] the transcript service would not say how long ${videoId} is: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return watchPageLength(videoId);
}

async function watchPageLength(videoId: string): Promise<number | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": UA, "accept-language": "en-US,en" } });
    if (!res.ok) return null;
    return parseLength(await res.text(), videoId);
  } catch {
    return null;
  }
}

// What becomes of a video the site found that it has never had, once YouTube has been asked
// whether it is a Short (`short`) and, if not, how long it is (`seconds`). One whose length is not
// known waits ("unknown") only while it is under six hours old (`published`); then it is taken.
export type NewVideo = "short" | "unsure" | "brief" | "unknown" | "take";
export function newVideoVerdict(short: boolean | null, seconds: number | null, published: Date, now = Date.now()): NewVideo {
  if (short === true) return "short";
  if (short === null) return "unsure";
  if (seconds == null || seconds <= 0) return holdsForLength(published, now) ? "unknown" : "take";
  return seconds < MIN_VIDEO_SECONDS ? "brief" : "take";
}

// A followed video whose analysis failed is tried again (src/ingest/run.ts) while it is under two
// days old, two hours after its last try, six tries in all, and not over the length limit. The
// one-time catch-up (src/worker/gap-catchup.ts) lifts the first three: `limits: false`.
export const RETRY_FOR_MS = 48 * 3600 * 1000; // after publishing
export const RETRY_GAP_MS = 2 * 3600 * 1000; // between tries
export const MOST_TRIES = 6;
export type FailedVideo = { published: Date; lastTry: Date; tries: number; tooLong: boolean };
export function mayRetry(v: FailedVideo, opts: { limits: boolean }, now = Date.now()): boolean {
  if (v.tooLong) return false;
  if (!opts.limits) return true;
  return now - v.published.getTime() < RETRY_FOR_MS && now - v.lastTry.getTime() > RETRY_GAP_MS && v.tries < MOST_TRIES;
}

// Whether such a video, the site's own find, is tried again, once its length has been sought
// (`seconds`: stored or learned): not when under two minutes; held while its length is not known
// and it is under six hours old; otherwise tried, a length not known included.
export type Retry = "retry" | "brief" | "unknown";
export function retryVerdict(seconds: number | null, published: Date, now = Date.now()): Retry {
  if (seconds == null || seconds <= 0) return holdsForLength(published, now) ? "unknown" : "retry";
  return tooShort(seconds) ? "brief" : "retry";
}

// Whether a video already here that the clear-out finds under two minutes is taken off: not when a
// person asked for some run of it (recorded since 20 Nov 2026), nor when it was first analysed before
// the site began following channels (22 Nov 2026: everything before was pasted by someone), nor when
// a report links to it. A video whose length is not known is never taken off.
export const FOLLOWING_BEGAN = new Date("2026-11-22T00:00:00Z");
export type ShortRow = { publicId: string; seconds: number | null; byPerson: boolean; firstAnalysed: Date | null };
export type ClearOut = "remove" | "by a person" | "before following began" | "in a report" | "length not known" | "long enough";
export function clearOutVerdict(row: ShortRow, inReport: Set<string>): ClearOut {
  if (row.seconds == null || row.seconds <= 0) return "length not known";
  if (row.seconds >= MIN_VIDEO_SECONDS) return "long enough";
  if (row.byPerson) return "by a person";
  if (row.firstAnalysed && row.firstAnalysed < FOLLOWING_BEGAN) return "before following began";
  if (inReport.has(row.publicId)) return "in a report";
  return "remove";
}

