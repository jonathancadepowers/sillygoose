// Everything the followed channels published in a window: the raw material of an issue of the
// report. Read-only. Used by the export (src/worker/edition-export.ts) and by the job that writes
// an issue (src/worker/edition-write.ts).
// `from` and `to` are days (2026-11-16), in UTC, both included. A video is in when its channel is
// followed, it was published in the window, and that was on or after the day the channel was
// first followed. Its newest finished analysis is the one used. Things hidden for everyone are
// in too, marked: hiding is a choice about a page, not about the data.
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { config } from "../config.js";
import { estimateCostUsd } from "../providers/llm/pricing.js";

export type WindowItem = { id: string; section: string; name: string; said: string; thing: string | null; role: string | null; kind: string | null; lab: string | null; tag: string | null; what: string; context: string | null; seconds: number; link: string | null; hidden: boolean };
export type WindowVideo = { publicId: string; youtubeId: string; title: string; channel: string; beat: string; publishedAt: Date | string; durationSeconds: number | null; summary: string | null; pipelineVersion: string | null; costUsd: number; items: WindowItem[] };
export type WindowChannel = { id: string; name: string; beat: string; followedFrom: Date | string; lastError: string | null; videos: number };
export type WindowMissing = { youtubeId: string; title: string; channel: string; publishedAt: Date | string; why: string };
export type WindowData = { window: { from: string; to: string }; made: string; channels: WindowChannel[]; videos: WindowVideo[]; missing: WindowMissing[] };

const q = async <T>(s: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(s)) as unknown as { rows: T[] }).rows;

// A day as the command is given it: 2026-11-16, a real date. Null when it is not one.
export function dayOf(s: string | undefined): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

export async function gatherWindow(from: string, to: string): Promise<WindowData> {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(new Date(`${to}T00:00:00Z`).getTime() + 24 * 3600 * 1000);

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

  const itemsOf = await itemsFor(videos.map((v) => v.analysis_id).filter((id): id is string => !!id));
  const channels = await q<{ youtube_id: string; name: string; beat: string; followed_from: Date; last_error: string | null }>(sql`select youtube_id, name, beat, followed_from, last_error from channels where active order by name`);
  return {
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
        items: itemsOf.get(v.analysis_id!) ?? [],
      })),
    // In the window and not analysed: what, and why. A video over the length limit is not
    // missing: those are skipped as a rule (config.MAX_VIDEO_SECONDS).
    missing: videos.filter((v) => !v.analysis_id && (v.duration_seconds ?? 0) <= config.MAX_VIDEO_SECONDS).map((v) => ({ youtubeId: v.external_id, title: v.title, channel: v.channel, publishedAt: v.published_at, why: v.failed ?? "not analysed yet" })),
  };
}

// The rows of some analyses, by analysis, each in the order the issue's writer is given them.
async function itemsFor(ids: string[]): Promise<Map<string, WindowItem[]>> {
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
        where i.analysis_id in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        order by i.analysis_id, i.section, i.timestamp_seconds`)
    : [];
  const itemsOf = new Map<string, WindowItem[]>();
  for (const i of items)
    itemsOf.set(i.analysis_id, [
      ...(itemsOf.get(i.analysis_id) ?? []),
      { id: i.id, section: i.section, name: i.section === "argument" ? i.name : (i.shown ?? i.name), said: i.name, thing: i.thing, role: i.role, kind: i.kind, lab: i.lab, tag: i.tag, what: i.novice, context: i.context, seconds: Math.round(i.seconds), link: i.section === "tool" ? i.link : null, hidden: i.hidden },
    ]);
  return itemsOf;
}

// Some videos by their public ids, each with its newest finished analysis, whether or not its channel
// is followed: the source data an answer to an editor's note is given (src/edition/answer.ts).
// A video with no finished analysis is left out.
export async function gatherVideos(publicIds: string[]): Promise<WindowVideo[]> {
  if (!publicIds.length) return [];
  type V = { public_id: string; external_id: string; title: string | null; channel: string | null; author: string | null; beat: string | null; published_at: Date; duration_seconds: number | null; analysis_id: string; summary: string | null; pipeline_version: string | null };
  const videos = await q<V>(sql`
    select s.public_id, s.external_id, s.title, c.name as channel, s.channel_name as author, c.beat, s.published_at, s.duration_seconds, a.id as analysis_id, a.summary, a.pipeline_version
    from sources s
    left join channels c on c.youtube_id = s.channel_id
    join lateral (select * from analyses x where x.source_id = s.id and x.status = 'complete' order by x.created_at desc limit 1) a on true
    where s.public_id in (${sql.join(
      publicIds.map((id) => sql`${id}`),
      sql`, `,
    )})`);
  const itemsOf = await itemsFor(videos.map((v) => v.analysis_id));
  return videos.map((v) => ({ publicId: v.public_id, youtubeId: v.external_id, title: v.title ?? "", channel: v.channel ?? v.author ?? "", beat: v.beat ?? "", publishedAt: v.published_at, durationSeconds: v.duration_seconds, summary: v.summary, pipelineVersion: v.pipeline_version, costUsd: 0, items: itemsOf.get(v.analysis_id) ?? [] }));
}
