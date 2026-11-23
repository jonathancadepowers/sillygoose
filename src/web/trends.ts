import { sql } from "drizzle-orm";
import { db } from "../db/client.js";

// Trends: what the analysed videos, taken together, talk about. Every thing
// (a tool, a company, a lab's model, a term) is counted once per video,
// under whichever of its names the video used, and ranked by how many
// different channels bring it up, then by how many videos. One creator
// saying a name in five videos is not a trend; five creators saying it is.
//
// Left out everywhere: what is on the site's hide list, anything that was in
// a video because it paid to be (a sponsor), and all but the newest finished
// analysis of each video.

export type TrendGroup = "tools" | "models" | "companies" | "terms";
export type TrendVideo = { publicId: string; title: string; channel: string | null; itemId: string };
export type TrendRow = { id: string; name: string; link: string | null; videos: number; channels: number; key: number; in: TrendVideo[] };
export type Trends = { videos: number; channels: number; groups: Record<TrendGroup, TrendRow[]> };

const MOST = 25; // rows a group
const q = async <T>(s: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(s)) as unknown as { rows: T[] }).rows;

// The newest finished analysis of each video.
const LATEST = sql`latest as (
  select distinct on (a.source_id) a.id, a.source_id
  from analyses a where a.status = 'complete'
  order by a.source_id, a.created_at desc)`;

let kept: { at: number; trends: Trends } | null = null;

export async function loadTrends(): Promise<Trends> {
  // Worked out at most once a minute: it reads every insight there is.
  if (kept && Date.now() - kept.at < 60_000) return kept.trends;

  type Row = { thing: string; section: string; lab: boolean; company: boolean; videos: number; channels: number; key: number };
  const rows = await q<Row>(sql`
    with ${LATEST}
    select coalesce(e.same_as, e.id) as thing, i.section,
      bool_or(i.lab is not null) as lab,
      avg(case when i.company then 1 else 0 end) > 0.5 as company,
      count(distinct s.id)::int as videos,
      count(distinct coalesce(s.channel_name, s.id::text))::int as channels,
      count(distinct s.id) filter (where i.role = 'key')::int as key
    from analysis_items i
    join latest l on l.id = i.analysis_id
    join sources s on s.id = l.source_id
    join entities e on e.id = i.entity_id
    where i.section in ('tool', 'term')
      and i.role is distinct from 'sponsor'
      and coalesce(e.same_as, e.id) not in (
        select coalesce(h.same_as, h.id) from default_hidden d join entities h on h.id = d.entity_id where d.active)
    group by 1, 2`);

  const groupOf = (r: Row): TrendGroup => (r.section === "term" ? "terms" : r.lab ? "models" : r.company ? "companies" : "tools");
  const ranked = (g: TrendGroup) =>
    rows
      .filter((r) => groupOf(r) === g)
      .sort((a, b) => b.channels - a.channels || b.videos - a.videos || b.key - a.key)
      .slice(0, MOST);
  const top: Record<TrendGroup, Row[]> = { tools: ranked("tools"), models: ranked("models"), companies: ranked("companies"), terms: ranked("terms") };
  const ids = Object.values(top).flatMap((g) => g.map((r) => r.thing));

  const names = ids.length ? await q<{ id: string; name: string; link: string | null }>(sql`select id, name, link from entities where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) : [];
  const nameOf = new Map(names.map((n) => [n.id, n]));
  // The videos each of them is in, the newest first, and the row to land on.
  const where = ids.length
    ? await q<{ thing: string; public_id: string; title: string; channel: string | null; item: string }>(sql`
        with ${LATEST}
        select distinct on (coalesce(e.same_as, e.id), s.id) coalesce(e.same_as, e.id) as thing, s.public_id, s.title, s.channel_name as channel, i.id as item
        from analysis_items i
        join latest l on l.id = i.analysis_id
        join sources s on s.id = l.source_id
        join entities e on e.id = i.entity_id
        where coalesce(e.same_as, e.id) in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) and i.role is distinct from 'sponsor' and s.title is not null
        order by coalesce(e.same_as, e.id), s.id, i.timestamp_seconds`)
    : [];
  const videosOf = new Map<string, TrendVideo[]>();
  for (const w of where) videosOf.set(w.thing, [...(videosOf.get(w.thing) ?? []), { publicId: w.public_id, title: w.title, channel: w.channel, itemId: w.item }]);

  const [totals] = await q<{ videos: number; channels: number }>(sql`with ${LATEST} select count(*)::int as videos, count(distinct s.channel_name)::int as channels from latest l join sources s on s.id = l.source_id`);
  const shape = (g: Row[]): TrendRow[] =>
    g.flatMap((r) => {
      const n = nameOf.get(r.thing);
      return n ? [{ id: r.thing, name: n.name, link: n.link, videos: r.videos, channels: r.channels, key: r.key, in: videosOf.get(r.thing) ?? [] }] : [];
    });
  const trends: Trends = { videos: totals?.videos ?? 0, channels: totals?.channels ?? 0, groups: { tools: shape(top.tools), models: shape(top.models), companies: shape(top.companies), terms: shape(top.terms) } };
  kept = { at: Date.now(), trends };
  return trends;
}
