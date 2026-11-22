// A channel's newest videos, read from the feed YouTube publishes for every
// channel (no key needed). The feed lists Shorts and streams not yet begun
// alongside real videos; those are passed over.

export type FeedVideo = { videoId: string; title: string; published: Date; views: number };

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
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

// A Short answers at its /shorts/ address; a full video is sent on from there to its watch page.
export async function isShort(videoId: string): Promise<boolean> {
  try {
    const res = await fetch(`https://www.youtube.com/shorts/${videoId}`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA } });
    return res.status === 200;
  } catch {
    return false;
  }
}

// The newest `most` full videos of a channel that people have already been able to watch.
export async function latestVideos(channelId: string, most = 1): Promise<FeedVideo[]> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`the channel's feed answered ${res.status}`);
  const out: FeedVideo[] = [];
  for (const video of parseFeed(await res.text())) {
    if (out.length >= most) break;
    // No views yet: a premiere or a stream that has not begun.
    if (video.views === 0) continue;
    if (await isShort(video.videoId)) continue;
    out.push(video);
  }
  return out;
}
