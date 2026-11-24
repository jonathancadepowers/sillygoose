import { asc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { channels } from "../db/schema.js";
import { CHANNELS, followedFrom } from "./channels.js";
import { UA } from "./youtube.js";

// The channels Silly Goose follows: the `channels` table, kept at /admin. Their new videos are
// analysed without anyone pasting a link (src/ingest/run.ts, every few hours), and they are what
// each issue of the report is drawn from. A channel taken off the list is kept, marked not
// active, so the videos it already gave and the issues that used them still know whose they are.

export const GROUPS = [
  { key: "news", label: "News and roundups" },
  { key: "builders", label: "Builders and coding" },
  { key: "practical", label: "Practical use and business" },
  { key: "depth", label: "Open models and technical depth" },
  { key: "interviews", label: "Long-form interviews" },
] as const;
export type Group = (typeof GROUPS)[number]["key"];
export const isGroup = (g: string): g is Group => GROUPS.some((x) => x.key === g);

// `from`: the first day its videos count. Earlier videos are never taken.
export type Followed = { id: string; name: string; handle: string; group: string; from: Date; active: boolean; checkedAt: Date | null; lastError: string | null; createdAt: Date };

export async function loadChannels(): Promise<Followed[]> {
  const rows = await db.select().from(channels).orderBy(asc(channels.name));
  return rows.map((r) => ({ id: r.youtubeId, name: r.name, handle: r.handle, group: r.beat, from: r.followedFrom, active: r.active, checkedAt: r.checkedAt, lastError: r.lastError, createdAt: r.createdAt }));
}
export const loadFollowed = async (): Promise<Followed[]> => (await loadChannels()).filter((c) => c.active);

// A channel's YouTube id by its name, for every channel ever followed: the report links a name to its channel.
export async function channelIdsByName(): Promise<Map<string, string>> {
  return new Map((await loadChannels()).map((c) => [c.name, c.id]));
}

// The channels the first issue of the report was built from (src/ingest/channels.ts), put on the
// list. Only fills in what is missing: a channel already there, or taken off since, is left alone.
export async function seedChannels(): Promise<number> {
  let added = 0;
  for (const c of CHANNELS) {
    const made = await db
      .insert(channels)
      .values({ youtubeId: c.id, name: c.name, handle: c.handle, beat: c.group, followedFrom: followedFrom(c), active: true })
      .onConflictDoNothing()
      .returning({ id: channels.youtubeId });
    added += made.length;
  }
  return added;
}

// What someone typed to name a channel: its address in any of YouTube's forms, its @handle, or its id.
// Looked up on YouTube for the channel's id, name and handle. A reason when it cannot be found.
export async function findChannel(typed: string): Promise<{ id: string; name: string; handle: string } | { error: string }> {
  const t = typed.trim();
  if (!t) return { error: "Paste the channel's address, its @handle, or its id." };
  let path: string | null = null;
  const id = t.match(/^(UC[\w-]{22})$/)?.[1] ?? t.match(/youtube\.com\/channel\/(UC[\w-]{22})/)?.[1];
  if (id) path = `/channel/${id}`;
  else {
    const handle = t.match(/youtube\.com\/(@[\w.-]+)/)?.[1] ?? t.match(/^(@?[\w.-]{3,30})$/)?.[1];
    const named = t.match(/youtube\.com\/(?:c|user)\/([\w.-]+)/);
    if (handle) path = `/${handle.startsWith("@") ? handle : `@${handle}`}`;
    else if (named) path = `/${named[0]!.split("youtube.com/")[1]}`;
  }
  if (!path) return { error: "That does not look like a YouTube channel. Paste its address, its @handle, or its id." };
  let html: string;
  try {
    const res = await fetch(`https://www.youtube.com${path}`, { headers: { "user-agent": UA, "accept-language": "en-US,en" }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return { error: "YouTube has no channel at that address." };
    if (!res.ok) return { error: `YouTube answered ${res.status}. Try again in a moment.` };
    html = await res.text();
  } catch {
    return { error: "YouTube did not answer. Try again in a moment." };
  }
  const found = html.match(/<meta itemprop="identifier" content="(UC[\w-]{22})"/)?.[1] ?? html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ?? html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1];
  if (!found) return { error: "YouTube's page for that did not say which channel it is." };
  const unescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const name = unescape(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? html.match(/<meta name="title" content="([^"]*)"/)?.[1] ?? "").trim();
  const handle = html.match(/"vanityChannelUrl":"https?:\/\/www\.youtube\.com\/@([\w.-]+)"/)?.[1] ?? html.match(/"canonicalBaseUrl":"\/@([\w.-]+)"/)?.[1] ?? "";
  return { id: found, name: name || handle || found, handle };
}

// On the list, from today: a new channel, or one taken off before and put back. A channel put
// back keeps the day it was first followed from.
export async function followChannel(c: { id: string; name: string; handle: string }, group: Group): Promise<"added" | "back" | "already"> {
  const known = await db.query.channels.findFirst({ where: eq(channels.youtubeId, c.id) });
  if (known?.active) return "already";
  if (known) {
    await db.update(channels).set({ active: true, name: c.name, handle: c.handle || known.handle, beat: group }).where(eq(channels.youtubeId, c.id));
    return "back";
  }
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  await db.insert(channels).values({ youtubeId: c.id, name: c.name, handle: c.handle, beat: group, followedFrom: today, active: true });
  return "added";
}

// Off the list: no longer looked at. Kept in the table, not active.
export async function unfollowChannel(id: string): Promise<boolean> {
  return (await db.update(channels).set({ active: false }).where(eq(channels.youtubeId, id)).returning({ id: channels.youtubeId })).length > 0;
}

// How many of each channel's videos the site has analysed since it was followed, by channel id.
export async function videoCounts(): Promise<Map<string, number>> {
  const res = (await db.execute(sql`
    select s.channel_id as id, count(*)::int as n
    from sources s join channels c on c.youtube_id = s.channel_id
    where s.published_at >= c.followed_from
      and exists (select 1 from analyses a where a.source_id = s.id and a.status = 'complete')
    group by s.channel_id`)) as unknown as { rows: { id: string; n: number }[] };
  return new Map(res.rows.map((r) => [r.id, r.n]));
}

// Each followed channel's most recently analyzed video, counted the same way
// as videoCounts (published since we began following it): by its YouTube id.
export async function latestVideos(): Promise<Map<string, { publicId: string; youtubeId: string; title: string | null }>> {
  const res = (await db.execute(sql`
    select distinct on (s.channel_id) s.channel_id as id, s.public_id, s.external_id, s.title
    from sources s
    join channels c on c.youtube_id = s.channel_id
    join analyses a on a.source_id = s.id and a.status = 'complete'
    where s.published_at >= c.followed_from
    order by s.channel_id, a.completed_at desc nulls last`)) as unknown as { rows: { id: string; public_id: string; external_id: string; title: string | null }[] };
  return new Map(res.rows.map((r) => [r.id, { publicId: r.public_id, youtubeId: r.external_id, title: r.title }]));
}
