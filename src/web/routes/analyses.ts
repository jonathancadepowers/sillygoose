import { loadBestMoments } from "../../analysis/best.js";
import { personasOf } from "../../analysis/personas.js";
import { Hono } from "hono";
import { and, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../db/client.js";
import { analyses, analysisItems, entities, itemTags, sources, tags, transcripts, type FrontierLab, type ItemSection, type ItemRole } from "../../db/schema.js";
import { enqueueAnalysis, enqueueEnrichment } from "../../db/queue.js";
import { config, isProduction } from "../../config.js";
import { refusalToStart, visitorKey } from "../limits.js";
import { progressOf } from "../progress.js";
import { hiddenThings } from "../notebook.js";
import { defaultThings } from "../admin.js";
import { parseReplay, replayClock, replayFailure, replayQuery, runTimes, type Replay } from "../replay.js";
import { canonicalUrl, parseYouTubeId } from "../../analysis/youtube.js";
import { estimateCostUsd } from "../../providers/llm/pricing.js";

export const analysesApi = new Hono();

// Find-or-create a source and a usable analysis for it, then redirect to its page.
// A completed analysis for the same video is reused; a running one is joined.
// The homepage asks for JSON instead: it stays where it is, follows the work
// through /api/analyses/:id, and goes to the page itself once it is ready.
// Open to anyone. A video that needs new (paid) work is refused once the
// visitor, or the site as a whole, has started its share for the day (see
// limits.ts).
analysesApi.post("/analyze", async (c) => {
  const wantsJson = (c.req.header("accept") ?? "").includes("application/json");
  const body = await c.req.parseBody();
  const input = String(body.url ?? "");
  const videoId = parseYouTubeId(input);
  if (!videoId) {
    const message = "That doesn't look like a YouTube link.";
    return wantsJson ? c.json({ error: message }, 400) : c.text(message, 400);
  }

  // A replay (see replay.ts) plays back a finished analysis and never starts one.
  if (body.replay != null) {
    const replay = parseReplay({ replay: String(body.replay) }, "start")!;
    const source = await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, videoId)) });
    const finished = source && (await db.query.analyses.findFirst({ where: and(eq(analyses.sourceId, source.id), eq(analyses.status, "complete")), orderBy: desc(analyses.createdAt) }));
    if (!source || !finished) {
      const message = "Replay needs a video that has already been analysed.";
      return wantsJson ? c.json({ error: message }, 400) : c.text(message, 400);
    }
    const path = `/a/${source.publicId}`;
    return wantsJson ? c.json({ id: finished.id, path, t0: replay.t0 }) : c.redirect(`${path}?replay=${replay.value}`);
  }

  // "force" re-analyses a video that already has an analysis. Development only.
  const force = !isProduction && body.force === "1";
  const started = await findOrCreateAnalysis(videoId, { force, requester: visitorKey(c.req.header("x-forwarded-for"), c.req.header("cf-connecting-ip")) });
  if ("refused" in started) return wantsJson ? c.json({ error: started.refused }, 429) : c.text(started.refused, 429);
  const id = started.id;
  const path = await publicPathOf(id);
  return wantsJson ? c.json({ id, path }) : c.redirect(path);
});

// How one analysis is getting on, by its unguessable id. Besides the status
// it reports what has been learned so far, in the order the work learns it:
// the video's title, channel and length, then how many words of transcript
// were read, then how many items of each kind were found. The homepage shows
// these as they arrive.
analysesApi.get("/api/analyses/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "not found" }, 404);
  const row = await db.query.analyses.findFirst({ where: eq(analyses.id, id) });
  if (!row) return c.json({ error: "not found" }, 404);
  const source = await db.query.sources.findFirst({ where: eq(sources.id, row.sourceId) });
  // A replay: the homepage's wait, played back from the stored run.
  const replay = parseReplay(c.req.query(), "start");
  const data = replay && source ? await loadPublicAnalysis(source.publicId, replay) : null;
  if (data?.played && data.analysis) {
    const { at, times } = data.played;
    return c.json({
      id: row.id,
      status: data.analysis.status,
      error: data.analysis.error,
      model: row.model,
      enrichmentStatus: data.analysis.enrichmentStatus,
      enrichmentError: null,
      path: `/a/${data.source.publicId}`,
      title: data.source.title,
      channel: data.source.channelName,
      // The length is learned a little after the title.
      durationSeconds: at >= (times.title + times.extracting) / 2 ? data.source.durationSeconds : null,
      words: null,
      counts: null,
      costUsd: null,
    });
  }
  const transcript = source
    ? await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, source.id), columns: { wordCount: true } })
    : undefined;
  let counts: Record<ItemSection, number> | null = null;
  if (row.status === "complete") {
    counts = { tool: 0, term: 0, argument: 0 };
    const tallies = await db
      .select({ section: analysisItems.section, n: count() })
      .from(analysisItems)
      .where(eq(analysisItems.analysisId, id))
      .groupBy(analysisItems.section);
    for (const t of tallies) counts[t.section] = Number(t.n);
  }
  return c.json({
    id: row.id,
    status: row.status,
    error: row.error,
    model: row.model,
    enrichmentStatus: row.enrichmentStatus,
    enrichmentError: row.enrichmentError,
    path: source ? `/a/${source.publicId}` : null,
    title: source?.title ?? null,
    channel: source?.channelName ?? null,
    durationSeconds: source?.durationSeconds ?? null,
    words: transcript?.wordCount ?? null,
    counts,
    costUsd: row.status === "complete" ? analysisCostUsd(row) : null,
  });
});

// Re-run pass 2 only (look the links up again). Dev use.
analysesApi.post("/analyses/:id/enrich", async (c) => {
  const id = c.req.param("id");
  const row = await db.query.analyses.findFirst({ where: eq(analyses.id, id) });
  if (!row) return c.text("not found", 404);
  if (row.status !== "complete") return c.text("analysis is not complete yet", 409);
  await db.update(analyses).set({ enrichmentStatus: "pending", enrichmentError: null }).where(eq(analyses.id, id));
  await enqueueEnrichment(id, true);
  return c.redirect(await publicPathOf(id));
});

// Returns the analysis to follow, or, when the video would need new work and
// a daily limit is used up, why it was refused. Nothing is stored for a
// refused request.
export async function findOrCreateAnalysis(
  videoId: string,
  // `ours`: started by the site itself (a followed channel's new video), not by a visitor: no daily limit applies.
  // `channelId`, `publishedAt`: what the channel's feed says of a video the site found itself; `durationSeconds`, its length, as YouTube gave it.
  opts: { force?: boolean; requester?: string | null; ours?: boolean; channelId?: string; publishedAt?: Date; durationSeconds?: number | null } = {},
): Promise<{ id: string } | { refused: string }> {
  let source = await db.query.sources.findFirst({
    where: and(eq(sources.kind, "youtube"), eq(sources.externalId, videoId)),
  });
  if (source && !opts.force) {
    const existing = await db.query.analyses.findFirst({
      where: eq(analyses.sourceId, source.id),
      orderBy: desc(analyses.createdAt),
    });
    if (existing && existing.status !== "failed") return { id: existing.id };
  }
  // From here on it is new work.
  if (!opts.force && !opts.ours) {
    const refused = await refusalToStart(opts.requester ?? null);
    if (refused) return { refused };
  }
  if (!source) {
    [source] = await db
      .insert(sources)
      .values({ kind: "youtube", externalId: videoId, url: canonicalUrl(videoId), channelId: opts.channelId ?? null, publishedAt: opts.publishedAt ?? null, durationSeconds: opts.durationSeconds ?? null })
      .returning();
  }
  const [created] = await db
    .insert(analyses)
    .values({ sourceId: source!.id, model: config.GEMINI_MODEL, status: "queued", requester: opts.requester ?? null })
    .returning();
  await enqueueAnalysis(created!.id);
  return { id: created!.id };
}

// A fresh run over a video that is already here (the admin page's "Rerun").
// The page shows the newest run, so it starts filling in again at once; the
// earlier run stays in the database. Refused while a run is still going.
export async function rerunAnalysis(publicId: string): Promise<"started" | "busy" | "missing"> {
  const source = await db.query.sources.findFirst({ where: eq(sources.publicId, publicId) });
  if (!source) return "missing";
  const latest = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, source.id), orderBy: desc(analyses.createdAt) });
  if (latest && latest.status !== "complete" && latest.status !== "failed") return "busy";
  const [created] = await db.insert(analyses).values({ sourceId: source.id, model: config.GEMINI_MODEL, status: "queued" }).returning();
  await enqueueAnalysis(created!.id);
  return "started";
}

// The public page of the source an analysis belongs to: /a/<short public id>.
async function publicPathOf(analysisId: string): Promise<string> {
  const [row] = await db
    .select({ publicId: sources.publicId })
    .from(analyses)
    .innerJoin(sources, eq(sources.id, analyses.sourceId))
    .where(eq(analyses.id, analysisId));
  return row ? `/a/${row.publicId}` : "/";
}

// The sections whose items are things with a name, and so may get a link.
const linkable = (section: ItemSection): boolean => section === "tool" || section === "term";
// Only a tool has a site of its own that is looked up. A term gets a web search instead; a tip or a take, neither.
const lookedUp = (section: ItemSection): boolean => section === "tool";

// One extracted item placed in time: what the timeline needs to plot it.
export type Moment = { id: string; section: ItemSection; name: string; seconds: number };
// The same item as its section lists it: the moment, plus the words shown for it.
// `link` is the verified page of the tool or term it names, once the web check has found one.
// `context` is where in the video it came up (null on older analyses).
// `waiting`: the web check is still running and has not reached this tool or term.
// The thing an entity is another name for, joined beside it.
const shown = alias(entities, "shown");

export type PageItem = Moment & {
  novice: string;
  context: string | null;
  link: string | null;
  // What to search the web for to read more (null on analyses made before it was written).
  search: string | null;
  // How much it matters to the video (null on analyses made before it was asked).
  role: ItemRole | null;
  // Its three tags, in order; none on an analysis made before tags, or until they are chosen.
  tags: string[];
  waiting: boolean;
  // The person looking has hidden the thing this is about (see notebook.ts).
  hidden: boolean;
  // A tool that is a frontier lab's model: listed apart, in the Tools section's fold.
  lab: FrontierLab | null;
};

// The public page is addressed by the source's short public ID and shows the
// source's latest analysis, finished or not: a page can be read while its
// analysis is still being made. (If the latest run failed and an earlier one
// finished, the earlier one is shown.)
//
// With `replay`, a finished analysis is shown as it stood part of the way
// through its run (see replay.ts): the same rows, less whatever had not
// arrived yet. Nothing is changed in the database.
//
// With `viewerId`, insights about things that person has hidden are taken
// out of `moments` (and so off the timeline and out of the counts) and given
// separately as `hiddenItems`. With `visitor` (someone looking who is not
// signed in), the same is done with the site's default hide list.
export async function loadPublicAnalysis(publicId: string, replay: Replay | null = null, viewerId: string | null = null, visitor = false) {
  let source = await db.query.sources.findFirst({ where: eq(sources.publicId, publicId) });
  if (!source) return null;
  let analysis = (await db.query.analyses.findFirst({ where: eq(analyses.sourceId, source.id), orderBy: desc(analyses.createdAt) })) ?? null;
  if (analysis?.status === "failed") {
    analysis =
      (await db.query.analyses.findFirst({
        where: and(eq(analyses.sourceId, source.id), eq(analyses.status, "complete")),
        orderBy: desc(analyses.createdAt),
      })) ?? analysis;
  }
  // Every item extracted so far with the moment it comes up in the source, in
  // time order. The timeline plots these, the sections list them, and the
  // count chips are tallied from the same rows so none of the three can disagree.
  let rows = analysis
    ? await db
        .select({
          id: analysisItems.id,
          section: analysisItems.section,
          position: analysisItems.position,
          foundAt: analysisItems.createdAt,
          name: analysisItems.name,
          seconds: analysisItems.timestampSeconds,
          novice: analysisItems.novice,
          context: analysisItems.context,
          search: analysisItems.search,
          role: analysisItems.role,
          lab: analysisItems.lab,
          // The name the thing is shown by, when it is known by more than one (see names.ts).
          shownAs: sql<string | null>`coalesce(${shown.name}, ${entities.name})`,
          // This name's own page, or the page of the thing it is a name for.
          link: sql<string | null>`coalesce(${entities.link}, ${shown.link})`,
          thing: sql<string | null>`coalesce(${entities.sameAs}, ${entities.id})`,
          entityChecked: entities.enrichedAt,
          entityError: entities.enrichmentError,
        })
        .from(analysisItems)
        .leftJoin(entities, eq(analysisItems.entityId, entities.id))
        .leftJoin(shown, eq(shown.id, entities.sameAs))
        .where(eq(analysisItems.analysisId, analysis.id))
        .orderBy(analysisItems.timestampSeconds, analysisItems.section, analysisItems.position)
    : [];
  // The names the summary mentions, each with the verified page the web
  // check found for it (null until it has, or when it found none).
  const named = analysis?.summaryMentions ?? [];
  const ids = named.map((m) => m.entityId).filter((id): id is string => !!id);
  const found = ids.length ? await db.select({ id: entities.id, link: entities.link, checked: entities.enrichedAt }).from(entities).where(inArray(entities.id, ids)) : [];
  const entityOf = new Map(found.map((e) => [e.id, e]));
  let mentions: SummaryLink[] = named.map((m) => ({ text: m.text, link: (m.entityId && entityOf.get(m.entityId)?.link) || null }));

  // Replay: wind everything back to how it stood `at` milliseconds into the run.
  let now = Date.now();
  let played: { at: number; times: ReturnType<typeof runTimes> } | null = null;
  const finished = analysis?.status === "complete" && (analysis.enrichmentStatus === "complete" || analysis.enrichmentStatus === "failed");
  if (replay && analysis && finished) {
    const start = analysis.createdAt.getTime();
    const since = (d: Date | null | undefined) => (d ? d.getTime() - start : null);
    const times = runTimes({
      marks: analysis.marks,
      completeAt: since(analysis.completedAt),
      endAt: since(analysis.enrichedAt),
      rows: rows.map((r) => ({ id: r.id, section: r.section, position: r.position, foundAt: since(r.foundAt), checkedAt: linkable(r.section) ? since(r.entityChecked) : since(r.foundAt) })),
      mentionAt: named.map((m) => since(m.entityId ? entityOf.get(m.entityId)?.checked : null)),
    });
    const clock = replayClock(replay, times, now);
    const failure = replayFailure(replay, times);
    if (clock < times.end || failure) {
      const failed = !!failure && clock >= failure.at;
      const at = failure ? Math.min(clock, failure.at) : clock;
      played = { at, times };
      now = start + clock;
      const extracting = at >= times.extracting;
      const complete = at >= times.complete;
      const summarised = at >= times.summary;
      rows = rows
        .filter((r) => times.found.get(r.id)! <= at)
        .map((r) => (times.checked.get(r.id)! <= at ? r : { ...r, link: null, entityChecked: null, entityError: null }));
      mentions = summarised ? mentions.map((m, i) => (times.mentions[i]! <= at ? m : { ...m, link: null })) : [];
      // The web check's two counters, as near as the stored run can say: one
      // lookup for each item or name that had to wait for its result.
      const lookups = [...rows.filter((r) => times.checked.get(r.id)! > times.found.get(r.id)!).map((r) => times.checked.get(r.id)!), ...(summarised ? times.mentions.filter((m) => m > times.summary) : [])];
      const part = (name: "summary" | ItemSection) => (at >= (name === "summary" ? times.summary : times.done[name]) ? ("done" as const) : ("working" as const));
      analysis = {
        ...analysis,
        status: failed ? "failed" : complete ? "complete" : extracting ? "extracting" : "fetching_transcript",
        error: failed ? failure!.error : null,
        summary: summarised ? analysis.summary : null,
        summaryMentions: summarised ? analysis.summaryMentions : [],
        // The chapters were written beside the summary: they appear with it.
        chapters: summarised ? analysis.chapters : null,
        parts: extracting ? { summary: part("summary"), tool: part("tool"), term: part("term"), argument: part("argument"), ...(complete ? { sweep: at >= times.sweep ? ("done" as const) : ("working" as const) } : {}) } : {},
        enrichmentStatus: extracting ? "running" : "pending",
        enrichmentUsage: {},
        checkDone: lookups.filter((t) => t <= at).length,
        checkTotal: lookups.length,
      };
      if (at < times.title) source = { ...source, title: null, channelName: null };
    }
  }

  // A video's captions can give one thing two names ("Sol", then "Soul"):
  // once they are known to be one thing, the page lists it once, at its first mention.
  const listed = new Set<string>();
  rows = rows.filter((r) => {
    if (!linkable(r.section) || !r.thing) return true;
    if (listed.has(`${r.section}|${r.thing}`)) return false;
    listed.add(`${r.section}|${r.thing}`);
    return true;
  });
  const counts: Record<ItemSection, number> = { tool: 0, term: 0, argument: 0 };
  for (const r of rows) counts[r.section]++;
  // What the reader sees of the link finding: of the tools listed, how many have been settled (a site
  // found, or looked for and not found). Not the lookups run, which leave out every tool already known.
  const toolRows = rows.filter((r) => lookedUp(r.section) && !r.lab);
  const links = played ? undefined : { done: toolRows.filter((r) => r.link || r.entityChecked || r.entityError).length, total: toolRows.length };
  const progress = progressOf(analysis, counts, !!source.title, now, links);
  // A playback run faster than life has less real time left to go.
  if (replay && played && progress.remaining != null) progress.remaining = Math.ceil(progress.remaining / replay.speed);
  // Each item's tags, in the order they were given.
  const tagRows = analysis
    ? await db
        .select({ itemId: itemTags.itemId, name: tags.name })
        .from(itemTags)
        .innerJoin(tags, eq(itemTags.tagId, tags.id))
        .innerJoin(analysisItems, eq(itemTags.itemId, analysisItems.id))
        .where(eq(analysisItems.analysisId, analysis.id))
        .orderBy(itemTags.position)
    : [];
  const tagsOf = new Map<string, string[]>();
  // In a playback the tags come with the end of the second look, as they did.
  if (!played || played.at >= played.times.sweep) for (const t of tagRows) tagsOf.set(t.itemId, [...(tagsOf.get(t.itemId) ?? []), t.name]);
  const hiddenByViewer = !rows.length ? new Set<string>() : viewerId ? await hiddenThings(viewerId) : visitor ? await defaultThings() : new Set<string>();
  const all: PageItem[] = rows.map(({ entityChecked, entityError, position, foundAt, thing, shownAs, ...r }) => ({
    ...r,
    // A tool or term goes by its thing's name, whatever this video called it. A tip or take keeps its own words.
    name: linkable(r.section) && shownAs ? shownAs : r.name,
    link: lookedUp(r.section) ? r.link : null,
    hidden: !!thing && hiddenByViewer.has(thing),
    tags: tagsOf.get(r.id) ?? [],
    // While the web check runs, a tool or term it has not reached yet is
    // "waiting": no link and no finished lookup. A take or tip never waits.
    waiting: progress.checking && lookedUp(r.section) && !r.lab && !r.link && !entityChecked && !entityError,
  }));
  // The frontier labs' models are named in video after video. They are kept
  // off the timeline and out of the counts, and listed in a fold of their own.
  // What the video is about comes first, then what it names in passing, then what paid to be
  // there; within each, in the order the video brings them up. (The timeline keeps its own order.)
  const rank = (m: PageItem): number => (m.role === "key" ? 0 : m.role === "sponsor" ? 2 : 1);
  all.sort((a, b) => rank(a) - rank(b));
  const moments = all.filter((m) => !m.hidden && !m.lab);
  const hiddenItems = all.filter((m) => m.hidden);
  const modelItems = all.filter((m) => !m.hidden && m.lab);
  for (const m of [...hiddenItems, ...modelItems]) counts[m.section]--;
  const costUsd = analysis?.status === "complete" ? analysisCostUsd(analysis) : null;
  // `replaying`: what to add to this page's addresses so the playback goes on.
  // The Best Three Moments (best.ts), once chosen: not in a playback, and without any the reader has hidden.
  const hiddenIds = new Set(hiddenItems.map((m) => m.id));
  const best: BestMoment[] = analysis?.status === "complete" && !played ? (await loadBestMoments(analysis.id)).filter((m) => !hiddenIds.has(m.itemId)) : [];
  // Above them in the tl;dr box, the "Only watch this video if…" line (watchIf.ts), by the same rule.
  const watchIf = analysis?.status === "complete" && !played ? (analysis.watchIf ?? null) : null;
  // And first in it, the personas the video is for (personas.ts), by the same rule: none when not chosen.
  const personas = analysis?.status === "complete" && !played ? personasOf(analysis.personas) : [];
  return { source, analysis, counts, moments, hiddenItems, modelItems, mentions, costUsd, progress, played, best, watchIf, personas, replaying: replay && played ? replayQuery(replay) : null };
}

// One of the Best Three Moments, as a page shows it.
export type BestMoment = Awaited<ReturnType<typeof loadBestMoments>>[number];

// A name in the summary and where it should lead.
export type SummaryLink = { text: string; link: string | null };

// What the model calls and web searches behind one analysis cost, at list
// price: the extraction plus the web check, as far as it has got. Null when
// the model's price is not known. (Worked out from today's price list each
// time, so a price change re-prices older analyses too.)
export function analysisCostUsd(a: Pick<typeof analyses.$inferSelect, "model" | "usage" | "enrichmentUsage">): number | null {
  const first = estimateCostUsd(a.model, a.usage);
  if (first == null) return null;
  return first + (estimateCostUsd(config.ENRICHMENT_MODEL || a.model, a.enrichmentUsage) ?? 0);
}

// An insight (a row of analysis_items) is not about a thing on the site's hide list. For every
// query that counts or ranks insights across videos.
export const NOT_HIDDEN_FOR_ALL = sql`not exists (
  select 1 from entities e
  where e.id = ${analysisItems.entityId}
    and coalesce(e.same_as, e.id) in (
      select coalesce(h.same_as, h.id) from default_hidden d join entities h on h.id = d.entity_id where d.active)
)`;

// One video in the library: what its row shows.
export type LibraryRow = {
  publicId: string;
  youtubeId: string;
  title: string;
  channel: string | null;
  durationSeconds: number | null;
  analysedAt: Date;
  // False while its analysis is still finding insights.
  complete: boolean;
  counts: Record<ItemSection, number>;
  // What the analysis cost to make, at list price (null when the model's price is not known).
  costUsd: number | null;
};

// Every video with an analysis to show, newest first: the latest run of each
// that did not fail. Capped, so the page stays one quick query however many
// there come to be.
export async function loadLibrary(limit = 300): Promise<LibraryRow[]> {
  const runs = await db
    .select({
      analysisId: analyses.id,
      status: analyses.status,
      analysedAt: analyses.createdAt,
      model: analyses.model,
      usage: analyses.usage,
      enrichmentUsage: analyses.enrichmentUsage,
      sourceId: sources.id,
      publicId: sources.publicId,
      youtubeId: sources.externalId,
      title: sources.title,
      channel: sources.channelName,
      durationSeconds: sources.durationSeconds,
    })
    .from(analyses)
    .innerJoin(sources, eq(sources.id, analyses.sourceId))
    .where(ne(analyses.status, "failed"))
    .orderBy(desc(analyses.createdAt))
    .limit(limit * 3);
  // The newest run of each video is the one its page shows.
  const seen = new Set<string>();
  const latest = runs.filter((r) => r.title && !seen.has(r.sourceId) && !!seen.add(r.sourceId)).slice(0, limit);
  if (latest.length === 0) return [];
  const tallies = await db
    .select({ analysisId: analysisItems.analysisId, section: analysisItems.section, n: count() })
    .from(analysisItems)
    .where(
      and(
        inArray(
          analysisItems.analysisId,
          latest.map((r) => r.analysisId),
        ),
        // A frontier lab's model is not counted among the tools (see loadPublicAnalysis).
        isNull(analysisItems.lab),
        // Nor is anything on the site's hide list, under any of its names. That list holds for
        // every page that adds things up (this one, and the trends to come), not only for a video's own page.
        NOT_HIDDEN_FOR_ALL,
      ),
    )
    .groupBy(analysisItems.analysisId, analysisItems.section);
  const countsOf = new Map<string, Record<ItemSection, number>>();
  for (const t of tallies) {
    const c = countsOf.get(t.analysisId) ?? { tool: 0, term: 0, argument: 0 };
    c[t.section] = Number(t.n);
    countsOf.set(t.analysisId, c);
  }
  return latest.map((r) => ({
    publicId: r.publicId,
    youtubeId: r.youtubeId,
    title: r.title!,
    channel: r.channel,
    durationSeconds: r.durationSeconds,
    analysedAt: r.analysedAt,
    complete: r.status === "complete",
    counts: countsOf.get(r.analysisId) ?? { tool: 0, term: 0, argument: 0 },
    costUsd: analysisCostUsd(r),
  }));
}
