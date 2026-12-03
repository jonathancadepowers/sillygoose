import { UA } from "./youtube.js";

// How long a video is, learned from YouTube before anything is spent on it. A video the site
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

// Null when YouTube would not say: the caller leaves the video for the next look rather than guess,
// as it does with a video that might be a Short.
export async function videoLength(videoId: string): Promise<number | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": UA, "accept-language": "en-US,en" } });
    if (!res.ok) return null;
    return parseLength(await res.text(), videoId);
  } catch {
    return null;
  }
}

// What becomes of a video the site found that it has never had, once YouTube has been asked
// whether it is a Short (`short`) and, if not, how long it is (`seconds`).
export type NewVideo = "short" | "unsure" | "brief" | "unknown" | "take";
export function newVideoVerdict(short: boolean | null, seconds: number | null): NewVideo {
  if (short === true) return "short";
  if (short === null) return "unsure";
  if (seconds == null || seconds <= 0) return "unknown";
  return seconds < MIN_VIDEO_SECONDS ? "brief" : "take";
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

