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

const WINDOW_DAYS = 14;
const q = async <T>(s: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(s)) as unknown as { rows: T[] }).rows;

// The newest finished analysis of each video, and when its video came out (the day it was analysed
// when YouTube's date is not known).
const LATEST = sql`latest as (
  select distinct on (a.source_id) a.id, a.source_id, a.created_at
  from analyses a where a.status = 'complete'
  order by a.source_id, a.created_at desc)`;
const HIDDEN_FOR_ALL = sql`(select coalesce(h.same_as, h.id) from default_hidden d join entities h on h.id = d.entity_id where d.active)`;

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
  recent: number; // videos in the last 14 days
  before: number; // videos in the 14 days before that
  first: Date; // when it first turned up
  item: string; // any insight about it (the hide switch works from one)
  things: string[]; // the entities it stands for, for hiding
};
export type Take = { id: string; text: string; channels: string[]; videos: number; publicId: string; seconds: number; item: string };
// `labModels`: every frontier lab model named, for the model race; `things` holds only those a video is about, like every other kind.
export type Board = { videos: number; channels: number; things: Thing[]; labModels: Thing[]; takes: Take[] };

let kept: { at: number; board: Board } | null = null;

export async function loadBoard(): Promise<Board> {
  // Worked out at most once a minute: it reads every insight there is.
  if (kept && Date.now() - kept.at < 60_000) return kept.board;

  const rows = await q<{
    thing: string; section: string; company: boolean; model: boolean; videos: number; channels: number; key: number; recent: number; before: number; first: Date; what: string | null; item: string;
  }>(sql`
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
      count(distinct sid)::int as videos,
      count(distinct ch)::int as channels,
      count(distinct sid) filter (where role = 'key')::int as key,
      count(distinct sid) filter (where at >= now() - make_interval(days => ${WINDOW_DAYS}))::int as recent,
      count(distinct sid) filter (where at >= now() - make_interval(days => ${WINDOW_DAYS * 2}) and at < now() - make_interval(days => ${WINDOW_DAYS}))::int as before,
      min(at) as first,
      (array_agg(novice order by (role = 'key') desc, at desc) filter (where coalesce(novice, '') <> ''))[1] as what,
      (array_agg(item::text order by (role = 'key') desc, at desc))[1] as item
    from x
    group by 1, 2
    having count(*) filter (where role = 'key') > 0`);

  // The frontier labs' models, one row a model by the name the analysis settled on.
  const models = await q<{ name: string; lab: string; videos: number; channels: number; key: number; recent: number; before: number; first: Date; what: string | null; item: string; things: string[] }>(sql`
    with ${LATEST}
    select mode() within group (order by i.name) as name, min(i.lab) as lab,
      coalesce(array_agg(distinct coalesce(e.same_as, e.id)::text) filter (where e.id is not null), '{}') as things,
      count(distinct s.id)::int as videos,
      count(distinct coalesce(s.channel_name, s.id::text))::int as channels,
      count(distinct s.id) filter (where i.role = 'key')::int as key,
      count(distinct s.id) filter (where coalesce(s.published_at, l.created_at) >= now() - make_interval(days => ${WINDOW_DAYS}))::int as recent,
      count(distinct s.id) filter (where coalesce(s.published_at, l.created_at) >= now() - make_interval(days => ${WINDOW_DAYS * 2}) and coalesce(s.published_at, l.created_at) < now() - make_interval(days => ${WINDOW_DAYS}))::int as before,
      min(coalesce(s.published_at, l.created_at)) as first,
      (array_agg(i.novice order by (i.role = 'key') desc) filter (where coalesce(i.novice, '') <> ''))[1] as what,
      (array_agg(i.id::text order by (i.role = 'key') desc))[1] as item
    from analysis_items i
    join latest l on l.id = i.analysis_id
    join sources s on s.id = l.source_id
    left join entities e on e.id = i.entity_id
    where i.lab is not null and i.role is distinct from 'sponsor'
      and (e.id is null or coalesce(e.same_as, e.id) not in ${HIDDEN_FOR_ALL})
    group by lower(regexp_replace(i.name, '[^a-zA-Z0-9.]', '', 'g'))`);

  const ids = rows.map((r) => r.thing);
  const names = ids.length ? await q<{ id: string; name: string; link: string | null }>(sql`select id, name, link from entities where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) : [];
  const nameOf = new Map(names.map((n) => [n.id, n]));
  const kindOf = (r: (typeof rows)[number], name: string): Kind =>
    r.section === "term" ? "terms" : PLATFORMS.has(name.toLowerCase()) ? "platforms" : r.model ? "models" : r.company ? "companies" : "tools";

  const things: Thing[] = rows.flatMap((r) => {
    const n = nameOf.get(r.thing);
    if (!n) return [];
    return [{ id: r.thing, kind: kindOf(r, n.name), name: n.name, what: r.what, link: n.link, lab: null, videos: r.videos, channels: r.channels, key: r.key, recent: r.recent, before: r.before, first: new Date(r.first), item: r.item, things: [r.thing] }];
  });
  const labModels: Thing[] = [];
  for (const m of models) {
    labModels.push({
      id: `model-${m.name.toLowerCase().replace(/[^a-z0-9.]/g, "")}`,
      kind: "models",
      name: m.name,
      what: m.what,
      link: `/models#${m.lab}`,
      lab: m.lab,
      videos: m.videos,
      channels: m.channels,
      key: m.key,
      recent: m.recent,
      before: m.before,
      first: new Date(m.first),
      item: m.item,
      things: m.things ?? [],
    });
  }
  const byRank = (a: Thing, b: Thing) => b.channels - a.channels || b.videos - a.videos || b.key - a.key || a.name.localeCompare(b.name);
  labModels.sort(byRank);
  things.push(...labModels.filter((m) => m.key > 0));
  things.sort((a, b) => b.channels - a.channels || b.videos - a.videos || b.key - a.key || a.name.localeCompare(b.name));

  // Takes made by more than one channel: the same point, in the analysis's words.
  const takes = await q<{ thing: string; text: string; channels: string[]; videos: number; public_id: string; seconds: number; item: string }>(sql`
    with ${LATEST}
    select coalesce(e.same_as, e.id) as thing,
      mode() within group (order by i.name) as text,
      array_agg(distinct s.channel_name) filter (where s.channel_name is not null) as channels,
      count(distinct s.id)::int as videos,
      (array_agg(s.public_id order by coalesce(s.published_at, l.created_at) desc))[1] as public_id,
      (array_agg(i.timestamp_seconds order by coalesce(s.published_at, l.created_at) desc))[1] as seconds,
      (array_agg(i.id::text order by coalesce(s.published_at, l.created_at) desc))[1] as item
    from analysis_items i
    join latest l on l.id = i.analysis_id
    join sources s on s.id = l.source_id
    join entities e on e.id = i.entity_id
    where i.section = 'argument' and i.role is distinct from 'sponsor'
      and coalesce(e.same_as, e.id) not in ${HIDDEN_FOR_ALL}
    group by 1
    having count(distinct coalesce(s.channel_name, s.id::text)) > 1
    order by count(distinct coalesce(s.channel_name, s.id::text)) desc, count(distinct s.id) desc
    limit 40`);

  const [totals] = await q<{ videos: number; channels: number }>(sql`with ${LATEST} select count(*)::int as videos, count(distinct s.channel_name)::int as channels from latest l join sources s on s.id = l.source_id`);
  const board: Board = {
    videos: totals?.videos ?? 0,
    channels: totals?.channels ?? 0,
    things,
    labModels,
    takes: takes.map((t) => ({ id: t.thing, text: t.text, channels: t.channels ?? [], videos: t.videos, publicId: t.public_id, seconds: Math.floor(t.seconds ?? 0), item: t.item })),
  };
  kept = { at: Date.now(), board };
  return board;
}

// The board as one person sees it: nothing hidden for everyone (asked afresh, so a thing an
// administrator has just hidden is gone at once) and nothing they have hidden for themselves.
export async function boardFor(hidden: Set<string>): Promise<Board> {
  const all = await loadBoard();
  const shown = (t: Thing) => !t.things.some((x) => hidden.has(x));
  return { ...all, things: all.things.filter(shown), labModels: all.labModels.filter(shown), takes: all.takes.filter((t) => !hidden.has(t.id)) };
}
export const ofKind = (b: Board, kind: Kind): Thing[] => b.things.filter((t) => t.kind === kind);

// What the videos said about one thing, the newest first: the moment, how it came up, and whether
// the video is about it.
export type Said = { publicId: string; title: string; channel: string | null; at: Date; seconds: number; context: string; key: boolean; item: string };
export async function saidAbout(thingIds: string[], limit = 200): Promise<Said[]> {
  if (!thingIds.length) return [];
  const rows = await q<{ public_id: string; title: string; channel: string | null; at: Date; seconds: number; context: string | null; key: boolean; item: string }>(sql`
    with ${LATEST}
    select distinct on (s.id) s.public_id, s.title, s.channel_name as channel, coalesce(s.published_at, l.created_at) as at,
      i.timestamp_seconds as seconds, i.context, (i.role = 'key') as key, i.id::text as item
    from analysis_items i
    join latest l on l.id = i.analysis_id
    join sources s on s.id = l.source_id
    join entities e on e.id = i.entity_id
    where coalesce(e.same_as, e.id) in (${sql.join(thingIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and i.role is distinct from 'sponsor' and s.title is not null
    order by s.id, (i.role = 'key') desc, i.timestamp_seconds`);
  return rows
    .map((r) => ({ publicId: r.public_id, title: r.title, channel: r.channel, at: new Date(r.at), seconds: Math.floor(r.seconds ?? 0), context: r.context ?? "", key: !!r.key, item: r.item }))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

// The things of the same kind that the same videos name: of the videos naming this one, how many
// also name each. Only things on the board (so only what this person may see), the most first.
export async function comesUpWith(thing: Thing, board: Board, most = 8): Promise<{ thing: Thing; n: number }[]> {
  const others = new Map(board.things.filter((t) => t.kind === thing.kind && t.id !== thing.id).flatMap((t) => t.things.map((x) => [x, t] as const)));
  if (!others.size || !thing.things.length) return [];
  const rows = await q<{ other: string; n: number }>(sql`
    with ${LATEST},
    mine as (
      select distinct l.source_id from analysis_items i join latest l on l.id = i.analysis_id join entities e on e.id = i.entity_id
      where coalesce(e.same_as, e.id) in (${sql.join(thing.things.map((id) => sql`${id}::uuid`), sql`, `)}) and i.role is distinct from 'sponsor')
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
