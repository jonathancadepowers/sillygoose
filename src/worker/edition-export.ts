// Writes out everything the followed channels published in a window, as one
// JSON document: the raw material of a report. Read-only.
//   locally:     npx tsx src/worker/edition-export.ts <from> <to>
//   production:  node dist/worker/edition-export.js <from> <to>
// <from> and <to> are days (2026-11-16), in UTC, both included.
// A video is in when its channel is followed, it was published in the window,
// and that was on or after the day the channel was first followed. Its newest
// finished analysis is the one written out. Things hidden for everyone are
// written out too, marked: hiding is a choice about a page, not about the data.
// The JSON is printed between two marker lines, so it can be cut out of a log.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { config } from "../config.js";
import { estimateCostUsd } from "../providers/llm/pricing.js";

const [from, to] = process.argv.slice(2);
if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
  console.error("Say the window: <from> <to>, as days like 2026-11-16.");
  process.exit(1);
}
const start = new Date(`${from}T00:00:00Z`);
const end = new Date(new Date(`${to}T00:00:00Z`).getTime() + 24 * 3600 * 1000);
const q = async <T>(s: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(s)) as unknown as { rows: T[] }).rows;

type V = { source_id: string; public_id: string; external_id: string; title: string; channel: string; channel_id: string; beat: string; published_at: Date; duration_seconds: number | null; analysis_id: string | null; summary: string | null; pipeline_version: string | null; model: string | null; usage: never; enrichment_usage: never; failed: string | null };
const videos = await q<V>(sql`
  select s.id as source_id, s.public_id, s.external_id, s.title, c.name as channel, c.youtube_id as channel_id, c.beat, s.published_at, s.duration_seconds,
    a.id as analysis_id, a.summary, a.pipeline_version, a.model, a.usage, a.enrichment_usage,
    (select f.error from analyses f where f.source_id = s.id and f.status = 'failed' order by f.created_at desc limit 1) as failed
  from sources s
  join channels c on c.youtube_id = s.channel_id and c.active
  left join lateral (select * from analyses x where x.source_id = s.id and x.status = 'complete' order by x.created_at desc limit 1) a on true
  where s.published_at >= ${start.toISOString()}::timestamptz and s.published_at < ${end.toISOString()}::timestamptz and s.published_at >= c.followed_from
  order by s.published_at`);

const ids = videos.map((v) => v.analysis_id).filter((id): id is string => !!id);
type I = { id: string; analysis_id: string; section: string; name: string; shown: string | null; thing: string | null; role: string | null; kind: string | null; lab: string | null; novice: string; context: string | null; seconds: number; link: string | null; tag: string | null; hidden: boolean };
const items = ids.length
  ? await q<I>(sql`
      select i.id, i.analysis_id, i.section, i.name, coalesce(c.name, e.name) as shown, coalesce(e.same_as, e.id)::text as thing, i.role, i.kind, i.lab, i.novice, i.context,
        i.timestamp_seconds as seconds, coalesce(e.link, c.link) as link,
        (select t.name from item_tags it join tags t on t.id = it.tag_id where it.item_id = i.id order by it.position limit 1) as tag,
        coalesce(e.same_as, e.id) in (select coalesce(h.same_as, h.id) from default_hidden d join entities h on h.id = d.entity_id where d.active) as hidden
      from analysis_items i
      left join entities e on e.id = i.entity_id
      left join entities c on c.id = e.same_as
      where i.analysis_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
      order by i.analysis_id, i.section, i.timestamp_seconds`)
  : [];
const itemsOf = new Map<string, I[]>();
for (const i of items) itemsOf.set(i.analysis_id, [...(itemsOf.get(i.analysis_id) ?? []), i]);

const channels = await q<{ youtube_id: string; name: string; beat: string; followed_from: Date; last_error: string | null }>(sql`select youtube_id, name, beat, followed_from, last_error from channels where active order by name`);
const out = {
  window: { from, to },
  made: new Date().toISOString(),
  channels: channels.map((c) => ({ id: c.youtube_id, name: c.name, beat: c.beat, followedFrom: c.followed_from, lastError: c.last_error, videos: videos.filter((v) => v.channel_id === c.youtube_id && v.analysis_id).length })),
  videos: videos
    .filter((v) => v.analysis_id)
    .map((v) => ({
      publicId: v.public_id,
      youtubeId: v.external_id,
      title: v.title,
      channel: v.channel,
      beat: v.beat,
      publishedAt: v.published_at,
      durationSeconds: v.duration_seconds,
      summary: v.summary,
      pipelineVersion: v.pipeline_version,
      costUsd: (estimateCostUsd(v.model, v.usage) ?? 0) + (estimateCostUsd(v.model, v.enrichment_usage) ?? 0),
      items: (itemsOf.get(v.analysis_id!) ?? []).map((i) => ({ id: i.id, section: i.section, name: i.section === "argument" ? i.name : (i.shown ?? i.name), said: i.name, thing: i.thing, role: i.role, kind: i.kind, lab: i.lab, tag: i.tag, what: i.novice, context: i.context, seconds: Math.round(i.seconds), link: i.section === "tool" ? i.link : null, hidden: i.hidden })),
    })),
  // In the window and not analysed: what, and why. A video over the length limit is not
  // missing: those are skipped as a rule (config.MAX_VIDEO_SECONDS).
  missing: videos.filter((v) => !v.analysis_id && (v.duration_seconds ?? 0) <= config.MAX_VIDEO_SECONDS).map((v) => ({ youtubeId: v.external_id, title: v.title, channel: v.channel, publishedAt: v.published_at, why: v.failed ?? "not analysed yet" })),
};
// Written out in full before leaving: a long document is still on its way down the pipe when the last line of code runs.
const text = `-----BEGIN EDITION DATA-----\n${JSON.stringify(out)}\n-----END EDITION DATA-----\n`;
await new Promise<void>((done) => process.stdout.write(text, () => done()));
await pool.end();
process.exitCode = 0;
