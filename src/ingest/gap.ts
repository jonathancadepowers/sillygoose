import type { CheckEvent } from "../db/schema.js";
import type { FeedVideo } from "./youtube.js";

// The videos the one-time catch-up (src/worker/gap-catchup.ts) goes through: the followed
// channels' videos the site missed from noon Chicago on 2 Dec 2026 (18:00 UTC).
export const GAP_BEGAN = new Date("2026-12-02T18:00:00Z");

export type GapFailed = { videoId: string; channelId: string | null; publishedAt: Date | null; title: string | null; at: Date };
export type GapVideo = { channel: { id: string; name: string }; video: FeedVideo };

// Every video a look named since the gap began (`events`, whatever it did with it), and every
// followed video whose analysis has failed since (`failed`), once each, the oldest first. A video
// of a channel no longer followed is left out.
export function gapVideos(followed: { id: string; name: string }[], events: CheckEvent[], failed: GapFailed[]): GapVideo[] {
  const byName = new Map(followed.map((c) => [c.name, c]));
  const byId = new Map(followed.map((c) => [c.id, c]));
  const found = new Map<string, GapVideo>();
  for (const e of events) {
    const channel = byName.get(e.channel);
    if (!e.videoId || !e.published || !channel || found.has(e.videoId)) continue;
    found.set(e.videoId, { channel: { id: channel.id, name: channel.name }, video: { videoId: e.videoId, title: e.title ?? "", published: new Date(e.published), views: 0 } });
  }
  for (const f of failed) {
    const channel = f.channelId ? byId.get(f.channelId) : undefined;
    if (!channel || found.has(f.videoId)) continue;
    found.set(f.videoId, { channel: { id: channel.id, name: channel.name }, video: { videoId: f.videoId, title: f.title ?? "", published: f.publishedAt ?? f.at, views: 0 } });
  }
  return [...found.values()].sort((a, b) => a.video.published.getTime() - b.video.published.getTime());
}
