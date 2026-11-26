import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { itemMarks, profileItems, shuffleSeen, users, type ItemSection } from "../db/schema.js";
import { defaultThings } from "./admin.js";
import { hiddenThings } from "./notebook.js";
import { KIND_OF } from "./shares.js";
import { searchUrl } from "./searchQuery.js";

// Shuffle: one insight at a time, beside its moment in the video.
//
// Which insights: every one listed on a video's page (the latest finished
// analysis of each YouTube video, a tool or term once per video under its
// first mention), except what is hidden for everyone or by this person, and
// except videos whose owners have turned embedding off.
//
// Which one next: at random, never one this person has been shown, never from
// the same video as the card before, and weighted towards newer videos, other
// videos than the last few, and another kind (tool, term, tip) than the last.

// How many seconds of the video play before the moment.
export const LEAD_SECONDS = 10;

export const SHUFFLE_KINDS: ItemSection[] = ["tool", "term", "argument"];

// How recent the videos: the past day, week or month (null: any time).
export const SHUFFLE_RANGES = { day: 1, week: 7, month: 30 } as const;
export type ShuffleRange = keyof typeof SHUFFLE_RANGES;
export type ShufflePrefs = { kinds: ItemSection[]; range: ShuffleRange | null };
export const cleanPrefs = (kinds: unknown, range: unknown): ShufflePrefs => {
  let k = Array.isArray(kinds) ? SHUFFLE_KINDS.filter((x) => kinds.includes(x)) : [];
  if (k.length === SHUFFLE_KINDS.length) k = [];
  return { kinds: k, range: typeof range === "string" && range in SHUFFLE_RANGES ? (range as ShuffleRange) : null };
};

// A signed-in person's filters, as they last left them.
export async function loadPrefs(userId: string): Promise<ShufflePrefs> {
  const u = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { shufflePrefs: true } });
  return cleanPrefs(u?.shufflePrefs?.kinds, u?.shufflePrefs?.range);
}
export async function savePrefs(userId: string, prefs: ShufflePrefs): Promise<void> {
  await db.update(users).set({ shufflePrefs: prefs }).where(eq(users.id, userId));
}

export type ShuffleCard = {
  id: string;
  section: ItemSection;
  kind: string; // "Tool", "Term" or "Tip"
  color: string;
  title: string;
  description: string;
  context: string | null;
  seconds: number;
  start: number; // where the player starts: LEAD_SECONDS before the moment
  yt: string; // the YouTube video id
  page: string; // the video's analysis page
  channel: string | null;
  video: string | null;
  posted: string | null; // when the video came out (ISO), for "2 days ago"
  tags: string[]; // its tags, in the order given (src/analysis/tags.ts)
  // As on a video's page: a tool's own site once found, else (and for a term) a web search for it; a tip has none.
  link: { href: string; label: string; hint: string; site: boolean } | null;
  pinned: boolean;
  hearted: boolean; // on their public profile (src/web/profile.ts)
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Who is shuffling: an account, or a signed-out visitor's cookie id.
export type Shuffler = { key: string; userId: string | null };
export const shufflerOf = (userId: string | null, cookieId: string | null): Shuffler | null =>
  userId ? { key: userId, userId } : cookieId && /^[A-Za-z0-9_-]{16,64}$/.test(cookieId) ? { key: `v:${cookieId}`, userId: null } : null;

// What this person has hidden, and what is hidden for everyone.
async function hiddenFor(s: Shuffler | null): Promise<string[]> {
  return [...new Set([...(await defaultThings()), ...(s?.userId ? await hiddenThings(s.userId) : [])])];
}

// The insights Shuffle can show, as SQL: one row per listed insight.
const ELIGIBLE = sql`
  with cur as (
    select distinct on (a.source_id) a.id, a.source_id, a.created_at
    from analyses a where a.status = 'complete'
    order by a.source_id, a.created_at desc
  ), listed as (
    select i.id, i.section, s.id as source_id, coalesce(s.published_at, cur.created_at) as at,
      coalesce(e.same_as, e.id) as thing,
      row_number() over (
        partition by i.analysis_id, i.section, case when i.section in ('tool', 'term') then coalesce(e.same_as, e.id, i.id) else i.id end
        order by i.timestamp_seconds, i.position
      ) as nth
    from analysis_items i
    join cur on cur.id = i.analysis_id
    join sources s on s.id = cur.source_id
    left join entities e on e.id = i.entity_id
    where s.kind = 'youtube' and s.embeddable is not false
  )`;

// The next card's id for this person, or null when they have seen them all.
// `exclude`: cards they have now but not yet been shown (the one waiting).
// `ahead`: the cards waiting to be shown, oldest first; for variety they count as the latest.
// `kinds`: which of tools, terms and tips to show (empty: all three). `range`: only videos from
// the past day, week or month (null: any time).
export async function pickNext(s: Shuffler | null, exclude: string[] = [], ahead: string[] = [], kinds: ItemSection[] = [], range: ShuffleRange | null = null): Promise<string | null> {
  const days = range ? SHUFFLE_RANGES[range] : null;
  const only = kinds.filter((k) => SHUFFLE_KINDS.includes(k));
  const hidden = await hiddenFor(s);
  const viewer = s?.key ?? "";
  const skip = exclude.filter((x) => UUID.test(x));
  // The last few cards shown: the latest first.
  let recent = s
    ? ((
        await db.execute(sql`
          select i.section, an.source_id, coalesce(e.same_as, e.id) as thing
          from shuffle_seen ss
          join analysis_items i on i.id = ss.item_id
          join analyses an on an.id = i.analysis_id
          left join entities e on e.id = i.entity_id
          where ss.viewer = ${viewer}
          order by ss.seen_at desc limit 6`)
      ).rows as { section: string; source_id: string; thing: string | null }[])
    : [];
  const queued = ahead.filter((x) => UUID.test(x));
  if (queued.length) {
    const rows = (
      await db.execute(sql`
        select i.id, i.section, an.source_id, coalesce(e.same_as, e.id) as thing
        from analysis_items i join analyses an on an.id = i.analysis_id left join entities e on e.id = i.entity_id
        where i.id = any(${sql.raw(arrayOf(queued))})`)
    ).rows as { id: string; section: string; source_id: string; thing: string | null }[];
    const byId = new Map(rows.map((r) => [r.id, r]));
    recent = [...queued.reverse().flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])), ...recent];
  }
  const last = recent[0];
  const sameKindTwice = recent[1] && last && recent[1].section === last.section;
  const recentVideos = recent.map((r) => r.source_id);
  // The same tool or term as one of the last few cards, from another video, all but never.
  const recentThings = recent.map((r) => r.thing).filter((t): t is string => !!t);
  const pick = async (notVideo: string | null): Promise<string | null> => {
    const rows = await db.execute(sql`
      ${ELIGIBLE}
      select l.id from listed l
      where l.nth = 1
        and (${only.length === 0} or l.section = any(${sql.raw(`array[${only.map((k) => `'${k}'`).join(",") || "''"}]::text[]`)}))
        and (${days}::int is null or l.at >= now() - make_interval(days => ${days}::int))
        and not exists (select 1 from shuffle_seen ss where ss.viewer = ${viewer} and ss.item_id = l.id)
        and (l.thing is null or not (l.thing = any(${sql.raw(arrayOf(hidden))})))
        and not (l.id = any(${sql.raw(arrayOf(skip))}))
        and (${notVideo}::uuid is null or l.source_id <> ${notVideo}::uuid)
      order by -ln(1 - random()) / (
        -- newer videos first: a week old counts two thirds, a month a third, six months a fourteenth
        (1.0 / (1 + extract(epoch from (now() - l.at)) / 86400 / 14))
        -- another kind than the last card's, and more so after two of a kind
        * (case when l.section = ${last?.section ?? ""} then ${sameKindTwice ? 0.15 : 0.4}::float8 else 1.0 end)
        -- other videos than the last few
        * (case when l.source_id = any(${sql.raw(arrayOf(recentVideos))}) then 0.3 else 1.0 end)
        -- not the same tool or term as one just shown
        * (case when l.thing = any(${sql.raw(arrayOf(recentThings))}) then 0.02 else 1.0 end)
      )
      limit 1`);
    return ((rows.rows as { id: string }[])[0]?.id ?? null) as string | null;
  };
  // Never the same video twice in a row, unless nothing else is left.
  return (await pick(last?.source_id ?? null)) ?? (last ? await pick(null) : null);
}

// A uuid array literal for SQL, from ids already known to be uuids.
const arrayOf = (ids: string[]): string => `array[${ids.filter((x) => UUID.test(x)).map((x) => `'${x}'`).join(",")}]::uuid[]`;

// One card, if it can be shown to this person: listed, not hidden, embeddable.
export async function loadCard(s: Shuffler | null, id: string): Promise<ShuffleCard | null> {
  if (!UUID.test(id)) return null;
  const hidden = await hiddenFor(s);
  const rows = await db.execute(sql`
    ${ELIGIBLE}
    select i.id, i.section, coalesce(sh.name, e.name, i.name) as shown, i.name, i.novice, i.context, i.timestamp_seconds as seconds,
      s.external_id as yt, s.public_id as page, s.channel_name as channel, s.title as video, s.published_at as posted,
      coalesce(e.link, sh.link) as site, i.search
    from listed l
    join analysis_items i on i.id = l.id
    join sources s on s.id = l.source_id
    left join entities e on e.id = i.entity_id
    left join entities sh on sh.id = e.same_as
    where l.id = ${id}::uuid and l.nth = 1
      and (l.thing is null or not (l.thing = any(${sql.raw(arrayOf(hidden))})))`);
  const r = (rows.rows as Record<string, unknown>[])[0];
  if (!r) return null;
  const section = r.section as ItemSection;
  const pinned = s?.userId ? !!(await db.query.itemMarks.findFirst({ where: and(eq(itemMarks.userId, s.userId), eq(itemMarks.itemId, id), eq(itemMarks.kind, "pin")), columns: { itemId: true } })) : false;
  const hearted = s?.userId ? !!(await db.query.profileItems.findFirst({ where: and(eq(profileItems.userId, s.userId), eq(profileItems.itemId, id), eq(profileItems.kind, "insight")), columns: { id: true } })) : false;
  const seconds = Number(r.seconds);
  const tagRows = (await db.execute(sql`select t.name from item_tags it join tags t on t.id = it.tag_id where it.item_id = ${id}::uuid order by it.position`)).rows as { name: string }[];
  return {
    id,
    section,
    kind: KIND_OF[section].word,
    color: KIND_OF[section].color,
    // A tool or term goes by its thing's name, as on the video's page; a tip keeps its own words.
    title: String(section === "argument" ? r.name : r.shown),
    description: String(r.novice),
    context: (r.context as string | null) ?? null,
    seconds,
    start: Math.max(0, Math.floor(seconds - LEAD_SECONDS)),
    yt: String(r.yt),
    page: `/a/${r.page}`,
    channel: (r.channel as string | null) ?? null,
    video: (r.video as string | null) ?? null,
    posted: r.posted ? new Date(r.posted as string).toISOString() : null,
    tags: tagRows.map((t) => t.name),
    link: linkFor(section, r.site as string | null, { name: String(section === "argument" ? r.name : r.shown), novice: String(r.novice), tags: tagRows.map((t) => t.name), search: (r.search as string | null) ?? null }),
    pinned,
    hearted,
  };
}

// This card has been shown to this person.
export async function markSeen(s: Shuffler, id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db.insert(shuffleSeen).values({ viewer: s.key, itemId: id }).onConflictDoNothing();
}

// "Start Over From the Top": forget what this person has been shown.
export async function forgetSeen(s: Shuffler): Promise<void> {
  await db.delete(shuffleSeen).where(eq(shuffleSeen.viewer, s.key));
}

// Someone who shuffled signed out has now signed in: what they were shown
// moves to their account.
export async function moveSeen(cookieId: string, userId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(cookieId)) return;
  const from = `v:${cookieId}`;
  await db.execute(sql`insert into shuffle_seen (viewer, item_id, seen_at) select ${userId}, item_id, seen_at from shuffle_seen where viewer = ${from} on conflict do nothing`);
  await db.delete(shuffleSeen).where(eq(shuffleSeen.viewer, from));
}

// How many channels are followed, for the end of the shuffle.
export async function followedCount(): Promise<number> {
  const r = await db.execute(sql`select count(*)::int as n from channels where active`);
  return Number((r.rows as { n: number }[])[0]?.n ?? 0);
}

// A card's link (see ShuffleCard.link).
function linkFor(section: ItemSection, site: string | null, item: { name: string; novice: string; tags: string[]; search: string | null }): ShuffleCard["link"] {
  if (section === "argument") return null;
  if (section === "tool" && site) {
    try {
      return { href: site, label: "Link", hint: `Open ${new URL(site).hostname.replace(/^www\./, "")}`, site: true };
    } catch {
      /* not a usable address: a search instead */
    }
  }
  return { href: searchUrl(item), label: "Search", hint: "Search the web for this", site: false };
}
