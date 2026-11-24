// A channel's newest videos, read from the feed YouTube publishes for every
// channel (no key needed). The feed lists Shorts and streams not yet begun
// alongside real videos; those are passed over.

export type FeedVideo = { videoId: string; title: string; published: Date; views: number };

export const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const text = (s: string): string => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

// What the feed holds, newest first (it carries the latest fifteen).
export function parseFeed(xml: string): FeedVideo[] {
  return xml
    .split("<entry>")
    .slice(1)
    .flatMap((entry) => {
      const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
      const published = entry.match(/<published>([^<]+)<\/published>/)?.[1];
      if (!videoId || !published) return [];
      return [{ videoId, title: text(entry.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""), published: new Date(published), views: Number(entry.match(/<media:statistics views="(\d+)"/)?.[1] ?? 0) }];
    })
    .sort((a, b) => b.published.getTime() - a.published.getTime());
}

// A Short answers at its /shorts/ address; a full video is sent on from there
// to its watch page. Null when YouTube would not say: the caller leaves the
// video for the next look rather than guess (a guess of "not a Short" would
// have every Short analysed the day YouTube changed how it answers).
export async function isShort(videoId: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${videoId}`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA } });
    if (res.status === 200) return true;
    if (res.status >= 300 && res.status < 400) return false;
    return null;
  } catch {
    return null;
  }
}

// Every video in a channel's feed published on or after `since`, newest first:
// not only the newest one or two, or a channel that posts three between looks
// loses one for good. Shorts are left out. So is anything with no views yet (a
// premiere or a stream that has not begun), which a later look will find.
// `unsure`: videos YouTube would not say were Shorts or not, left for next time.
export async function feedVideos(channelId: string, since: Date): Promise<{ videos: FeedVideo[]; unsure: number }> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`the channel's feed answered ${res.status}`);
  const all = parseFeed(await res.text());
  if (!all.length) throw new Error("the channel's feed was empty");
  return { videos: all.filter((v) => v.published >= since && v.views > 0), unsure: 0 };
}
