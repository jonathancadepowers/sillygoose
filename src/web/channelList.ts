import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { CHANNELS, FOLLOWED_FROM, type Channel } from "../ingest/channels.js";

// The followed channels as the channels page shows them: the list in code
// (src/ingest/channels.ts), in its groups, each with how many of its videos
// the site has analysed since it was first followed. A video counts once,
// however many times it was analysed.

export type ListedChannel = { id: string; name: string; handle: string; since: string; videos: number };
export type ChannelGroup = { key: Channel["group"]; label: string; channels: ListedChannel[] };
export type ChannelList = { total: number; videos: number; from: string; groups: ChannelGroup[] };

const GROUPS: { key: Channel["group"]; label: string }[] = [
  { key: "news", label: "News and roundups" },
  { key: "builders", label: "Builders and coding" },
  { key: "practical", label: "Practical use and business" },
  { key: "depth", label: "Open models and technical depth" },
  { key: "interviews", label: "Long-form interviews" },
];

let kept: { at: number; list: ChannelList } | null = null;

export async function loadChannelList(): Promise<ChannelList> {
  // Counted at most once a minute.
  if (kept && Date.now() - kept.at < 60_000) return kept.list;
  const res = (await db.execute(sql`
    select s.channel_id as id, count(*)::int as videos
    from sources s
    join channels c on c.youtube_id = s.channel_id and c.active
    where s.published_at >= c.followed_from
      and exists (select 1 from analyses a where a.source_id = s.id and a.status = 'complete')
    group by s.channel_id`)) as unknown as { rows: { id: string; videos: number }[] };
  const counts = new Map(res.rows.map((r) => [r.id, r.videos]));
  const groups = GROUPS.map((g) => ({
    ...g,
    channels: CHANNELS.filter((c) => c.group === g.key).map((c) => ({ id: c.id, name: c.name, handle: c.handle, since: c.since ?? FOLLOWED_FROM, videos: counts.get(c.id) ?? 0 })),
  }));
  const list: ChannelList = { total: CHANNELS.length, videos: groups.reduce((n, g) => n + g.channels.reduce((m, c) => m + c.videos, 0), 0), from: FOLLOWED_FROM, groups };
  kept = { at: Date.now(), list };
  return list;
}
