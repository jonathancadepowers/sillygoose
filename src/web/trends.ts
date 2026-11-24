import { sql } from "drizzle-orm";
import { db } from "../db/client.js";

// Trends: what every analysed video, taken together, is talking about. A thing (a tool, a model, a
// company, a platform, a term, or a take) is counted once per video, under whichever of its names
// the video used, and ranked by how many different channels bring it up, then by how many videos.
// One creator saying a name in five videos is not a trend; five creators saying it is.
//
// The kinds are kept strictly apart: no list on the page ever ranks one kind against another.
//   tools      products, apps and libraries (section "tool"), less the ones below
//   models     AI models: the frontier labs' (grouped by the name the analysis settled on) and every
//              other maker's (Kimi, DeepSeek), whatever the extraction filed them under
//   companies  companies and labs
//   platforms  the general-purpose places people work and post (YouTube, X, Slack, GitHub): named in
//              nearly every video in passing, never the subject. The data has no such kind, so it is
//              a fixed list of names here (PLATFORMS), easy to add to.
//   terms      jargon (section "term")
//   takes      tips and opinions (section "argument"), shown only when more than one channel makes them
//
// Everything is counted over one time range, the reader's choice (RANGES): a thing's videos and
// channels are those published in it, and what it is ranked by, what is "picking up" (against the
// same length of time just before) and what is new (first seen in it) all follow from that. A video's
// time is when it came out on YouTube (the day it was analysed, when that is not known).
//
// Left out everywhere: what is on the site's hide list and what the person looking has hidden (both
// passed in as `hidden`), anything that was in a video because it paid to be (a sponsor), and all but
// the newest finished analysis of each video. A ranked list keeps only what at least one video is
// actually about, not what every video names in passing.

export type Kind = "tools" | "models" | "companies" | "platforms" | "terms";
export const KINDS: { key: Kind; title: string; one: string }[] = [
  { key: "tools", title: "Tools", one: "Tool" },
  { key: "models", title: "Models", one: "Model" },
  { key: "companies", title: "Companies", one: "Company" },
  { key: "platforms", title: "Platforms", one: "Platform" },
  { key: "terms", title: "Terms", one: "Term" },
];

// General-purpose platforms, by their name in lower case. A thing by one of these names is a platform,
// whatever the extraction called it.
export const PLATFORMS = new Set(
  [
    "YouTube", "X", "Twitter", "Slack", "GitHub", "GitLab", "Discord", "Reddit", "LinkedIn", "TikTok", "Instagram", "Facebook", "Threads",
    "WhatsApp", "Telegram", "Gmail", "Google Docs", "Google Sheets", "Google Slides", "Google Drive", "Google Calendar", "Google Search",
    "Microsoft Excel", "Excel", "Microsoft Word", "Word", "PowerPoint", "Microsoft Teams", "Teams", "Outlook", "Zoom", "Substack", "Patreon",
    "Spotify", "Chrome", "Google Chrome", "Safari", "Firefox", "App Store", "Google Play", "Notion", "Dropbox", "WordPress", "Medium", "Twitch",
  ].map((n) => n.toLowerCase()),
);

export type Range = { key: string; label: string; short: string; days: number | null };
export const RANGES: Range[] = [
  { key: "7d", label: "Past week", short: "Week", days: 7 },
  { key: "14d", label: "Past 2 weeks", short: "2 weeks", days: 14 },
  { key: "30d", label: "Past month", short: "Month", days: 30 },
  { key: "all", label: "All time", short: "All time", days: null },
];
export const DEFAULT_RANGE = RANGES[1]!;
export const rangeOf = (key: string | undefined | null): Range => RANGES.find((r) => r.key === key) ?? DEFAULT_RANGE;

const q = async <T>(s: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(s)) as unknown as { rows: T[] }).rows;

// The newest finished analysis of each video, and when its video came out (the day it was analysed
// when YouTube's date is not known).
const LATEST = sql`latest as (
  select distinct on (a.source_id) a.id, a.source_id, a.created_at
  from analyses a where a.status = 'complete'
  order by a.source_id, a.created_at desc)`;
const HIDDEN_FOR_ALL = sql`(select coalesce(h.same_as, h.id) from default_hidden d join entities h on h.id = d.entity_id where d.active)`;
// Where a range starts, and where the one before it starts (null: all time).
const bounds = (r: Range): { since: string | null; prev: string | null } => {
  if (r.days == null) return { since: null, prev: null };
  const now = Date.now();
  return { since: new Date(now - r.days * 864e5).toISOString(), prev: new Date(now - 2 * r.days * 864e5).toISOString() };
};
// "Inside the range" and "in the stretch just before it", for a row whose time is `at`.
const IN = (since: string | null) => sql`(${since}::timestamptz is null or at >= ${since}::timestamptz)`;
const BEFORE = (since: string | null, prev: string | null) => sql`(${since}::timestamptz is not null and at >= ${prev}::timestamptz and at < ${since}::timestamptz)`;

// One thing, as every list on the page knows it.
export type Thing = {
  id: string; // the thing's entity (a frontier model: "model-<name>")
  kind: Kind;
  name: string;
  what: string | null; // in plain words
  link: string | null; // its own site, or the Frontier Models page
  lab: string | null; // a frontier model's lab
  videos: number;
  channels: number;
  key: number; // videos that are about it, not only naming it
  before: number; // videos in the period of the same length just before the range (none for all time)
  first: Date; // when it first turned up
  item: string; // any insight about it (the hide switch works from one)
  things: string[]; // the entities it stands for, for hiding
};
export type Take = { id: string; text: string; channels: string[]; videos: number; publicId: string; seconds: number; item: string };
// `labModels`: every frontier lab model named, for the model race; `things` holds only those a video is about, like every other kind.
export type Board = { range: Range; videos: number; channels: number; things: Thing[]; labModels: Thing[]; takes: Take[] };

const kept = new Map<string, { at: number; board: Board }>();

export async function loadBoard(range: Range = DEFAULT_RANGE): Promise<Board> {
  // Worked out at most once a minute for each range: it reads every insight there is.
  const had = kept.get(range.key);
  if (had && Date.now() - had.at < 60_000) return had.board;
  const { since, prev } = bounds(range);
  const W = IN(since);
  const P = BEFORE(since, prev);

  const rows = await q<{ thing: string; section: string; company: boolean; model: boolean; videos: number; channels: number; key: number; before: number; first: Date; what: string | null; item: string }>(sql`
    with ${LATEST},
    x as (
      select coalesce(e.same_as, e.id) as thing, i.section, i.kind, i.company, i.role, i.novice, i.id as item, s.id as sid,
        coalesce(s.channel_name, s.id::text) as ch, coalesce(s.published_at, l.created_at) as at
      from analysis_items i
      join latest l on l.id = i.analysis_id
      join sources s on s.id = l.source_id
      join entities e on e.id = i.entity_id
      where i.section in ('tool', 'term') and i.lab is null and i.role is distinct from 'sponsor'
        and coalesce(e.same_as, e.id) not in ${HIDDEN_FOR_ALL})
    select thing, section,
      avg(case when company or kind = 'company' then 1 else 0 end) > 0.5 as company,
      avg(case when kind = 'model' then 1 else 0 end) > 0.5 as model,
      count(distinct sid) filter (where ${W})::int as videos,
      count(distinct ch) filter (where ${W})::int as channels,
      count(distinct sid) filter (where role = 'key' and ${W})::int as key,
      count(distinct sid) filter (where ${P})::int as before,
      min(at) as first,
      (array_agg(novice order by ${W} desc, (role = 'key') desc, at desc) filter (where coalesce(novice, '') <> ''))[1] as what,
      (array_agg(item::text order by ${W} desc, (role = 'key') desc, at desc))[1] as item
    from x
    group by 1, 2
    having count(*) filter (where role = 'key' and ${W}) > 0`);

  // The frontier labs' models, one row a model by the name the analysis settled on.
  const models = await q<{ name: string; lab: string; videos: number; channels: number; key: number; before: number; first: Date; what: string | null; item: string; things: string[] }>(sql`
    with ${LATEST},
    x as (
      select lower(regexp_replace(i.name, '[^a-zA-Z0-9.]', '', 'g')) as k, i.name, i.lab, coalesce(e.same_as, e.id) as thing, i.role, i.novice, i.id as item,
        s.id as sid, coalesce(s.channel_name, s.id::text) as ch, coalesce(s.published_at, l.created_at) as at
      from analysis_items i
      join latest l on l.id = i.analysis_id
      join sources s on s.id = l.source_id
      left join entities e on e.id = i.entity_id
      where i.lab is not null and i.role is distinct from 'sponsor'
        and (e.id is null or coalesce(e.same_as, e.id) not in ${HIDDEN_FOR_ALL}))
    select mode() within group (order by name) as name, min(lab) as lab,
      coalesce(array_agg(distinct thing::text) filter (where thing is not null), '{}') as things,
      count(distinct sid) filter (where ${W})::int as videos,
      count(distinct ch) filter (where ${W})::int as channels,
      count(distinct sid) filter (where role = 'key' and ${W})::int as key,
      count(distinct sid) filter (where ${P})::int as before,
      min(at) as first,
      (array_agg(novice order by ${W} desc, (role = 'key') desc) filter (where coalesce(novice, '') <> ''))[1] as what,
      (array_agg(item::text order by ${W} desc, (role = 'key') desc))[1] as item
    from x
    group by k
    having count(*) filter (where ${W}) > 0`);

  const ids = rows.map((r) => r.thing);
  const names = ids.length ? await q<{ id: string; name: string; link: string | null }>(sql`select id, name, link from entities where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) : [];
  const nameOf = new Map(names.map((n) => [n.id, n]));
  const kindOf = (r: (typeof rows)[number], name: string): Kind =>
    r.section === "term" ? "terms" : PLATFORMS.has(name.toLowerCase()) ? "platforms" : r.model ? "models" : r.company ? "companies" : "tools";

  const things: Thing[] = rows.flatMap((r) => {
    const n = nameOf.get(r.thing);
    if (!n) return [];
    return [{ id: r.thing, kind: kindOf(r, n.name), name: n.name, what: r.what, link: n.link, lab: null, videos: r.videos, channels: r.channels, key: r.key, before: r.before, first: new Date(r.first), item: r.item, things: [r.thing] }];
  });
  const labModels: Thing[] = models.map((m) => ({
    id: `model-${m.name.toLowerCase().replace(/[^a-z0-9.]/g, "")}`,
    kind: "models",
    name: m.name,
    what: m.what,
    link: `/models#${m.lab}`,
    lab: m.lab,
    videos: m.videos,
    channels: m.channels,
    key: m.key,
    before: m.before,
    first: new Date(m.first),
    item: m.item,
    things: m.things ?? [],
  }));
  const byRank = (a: Thing, b: Thing) => b.channels - a.channels || b.videos - a.videos || b.key - a.key || a.name.localeCompare(b.name);
  labModels.sort(byRank);
  things.push(...labModels.filter((m) => m.key > 0));
  things.sort(byRank);

  // Takes made by more than one channel in the range: the same point, in the analysis's words.
  const takes = await q<{ thing: string; text: string; channels: string[]; videos: number; public_id: string; seconds: number; item: string }>(sql`
    with ${LATEST},
    x as (
      select coalesce(e.same_as, e.id) as thing, i.name, i.timestamp_seconds, i.id as item, s.id as sid, s.public_id, s.channel_name,
        coalesce(s.channel_name, s.id::text) as ch, coalesce(s.published_at, l.created_at) as at
      from analysis_items i
      join latest l on l.id = i.analysis_id
      join sources s on s.id = l.source_id
      join entities e on e.id = i.entity_id
      where i.section = 'argument' and i.role is distinct from 'sponsor'
        and coalesce(e.same_as, e.id) not in ${HIDDEN_FOR_ALL})
    select thing,
      mode() within group (order by name) as text,
      array_agg(distinct channel_name) filter (where channel_name is not null and ${W}) as channels,
      count(distinct sid) filter (where ${W})::int as videos,
      (array_agg(public_id order by at desc) filter (where ${W}))[1] as public_id,
      (array_agg(timestamp_seconds order by at desc) filter (where ${W}))[1] as seconds,
      (array_agg(item::text order by at desc) filter (where ${W}))[1] as item
    from x
    group by 1
    having count(distinct ch) filter (where ${W}) > 1
    order by count(distinct ch) filter (where ${W}) desc, count(distinct sid) filter (where ${W}) desc
    limit 40`);

  const [totals] = await q<{ videos: number; channels: number }>(sql`
    with ${LATEST}, x as (select s.id, s.channel_name, coalesce(s.published_at, l.created_at) as at from latest l join sources s on s.id = l.source_id)
    select count(*) filter (where ${W})::int as videos, count(distinct channel_name) filter (where ${W})::int as channels from x`);
  const board: Board = {
    range,
    videos: totals?.videos ?? 0,
    channels: totals?.channels ?? 0,
    things,
    labModels,
    takes: takes.map((t) => ({ id: t.thing, text: t.text, channels: t.channels ?? [], videos: t.videos, publicId: t.public_id, seconds: Math.floor(t.seconds ?? 0), item: t.item })),
  };
  kept.set(range.key, { at: Date.now(), board });
  return board;
}

// The board as one person sees it: nothing hidden for everyone (asked afresh, so a thing an
// administrator has just hidden is gone at once) and nothing they have hidden for themselves.
export async function boardFor(hidden: Set<string>, range: Range = DEFAULT_RANGE): Promise<Board> {
  const all = await loadBoard(range);
  const shown = (t: Thing) => !t.things.some((x) => hidden.has(x));
  return { ...all, things: all.things.filter(shown), labModels: all.labModels.filter(shown), takes: all.takes.filter((t) => !hidden.has(t.id)) };
}
export const ofKind = (b: Board, kind: Kind): Thing[] => b.things.filter((t) => t.kind === kind);

// What the videos in the range said about one thing, the newest first: the moment, how it came up,
// and whether the video is about it.
export type Said = { publicId: string; title: string; channel: string | null; at: Date; seconds: number; context: string; key: boolean; item: string };
export async function saidAbout(thingIds: string[], range: Range = DEFAULT_RANGE, limit = 200): Promise<Said[]> {
  if (!thingIds.length) return [];
  const { since } = bounds(range);
  const rows = await q<{ public_id: string; title: string; channel: string | null; at: Date; seconds: number; context: string | null; key: boolean; item: string }>(sql`
    with ${LATEST},
    x as (
      select s.id as sid, s.public_id, s.title, s.channel_name as channel, coalesce(s.published_at, l.created_at) as at,
        i.timestamp_seconds as seconds, i.context, (i.role = 'key') as key, i.id::text as item
      from analysis_items i
      join latest l on l.id = i.analysis_id
      join sources s on s.id = l.source_id
      join entities e on e.id = i.entity_id
      where coalesce(e.same_as, e.id) in (${sql.join(thingIds.map((id) => sql`${id}::uuid`), sql`, `)})
        and i.role is distinct from 'sponsor' and s.title is not null)
    select distinct on (sid) public_id, title, channel, at, seconds, context, key, item
    from x where ${IN(since)}
    order by sid, key desc, seconds`);
  return rows
    .map((r) => ({ publicId: r.public_id, title: r.title, channel: r.channel, at: new Date(r.at), seconds: Math.floor(r.seconds ?? 0), context: r.context ?? "", key: !!r.key, item: r.item }))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

// The things of the same kind that the same videos (in the range) name: of the videos naming this
// one, how many also name each. Only things on the board (so only what this person may see), the most first.
export async function comesUpWith(thing: Thing, board: Board, most = 8): Promise<{ thing: Thing; n: number }[]> {
  const others = new Map(board.things.filter((t) => t.kind === thing.kind && t.id !== thing.id).flatMap((t) => t.things.map((x) => [x, t] as const)));
  if (!others.size || !thing.things.length) return [];
  const { since } = bounds(board.range);
  const rows = await q<{ other: string; n: number }>(sql`
    with ${LATEST},
    mine as (
      select distinct l.source_id
      from analysis_items i
      join latest l on l.id = i.analysis_id
      join sources s on s.id = l.source_id
      join entities e on e.id = i.entity_id
      where coalesce(e.same_as, e.id) in (${sql.join(thing.things.map((id) => sql`${id}::uuid`), sql`, `)}) and i.role is distinct from 'sponsor'
        and (${since}::timestamptz is null or coalesce(s.published_at, l.created_at) >= ${since}::timestamptz))
    select coalesce(e.same_as, e.id)::text as other, count(distinct l.source_id)::int as n
    from analysis_items i
    join latest l on l.id = i.analysis_id
    join mine m on m.source_id = l.source_id
    join entities e on e.id = i.entity_id
    where i.role is distinct from 'sponsor' and i.section in ('tool', 'term')
    group by 1
    order by 2 desc
    limit 400`);
  const seen = new Set<string>();
  const out: { thing: Thing; n: number }[] = [];
  for (const r of rows) {
    const t = others.get(r.other);
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push({ thing: t, n: r.n });
    if (out.length >= most) break;
  }
  return out;
}
