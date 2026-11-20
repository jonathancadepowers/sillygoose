import { Hono } from "hono";
import { and, count, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, entities, sources, transcripts, type ItemSection } from "../../db/schema.js";
import { enqueueAnalysis, enqueueEnrichment } from "../../db/queue.js";
import { config, isProduction } from "../../config.js";
import { refusalToStart, visitorKey } from "../limits.js";
import { progressOf } from "../progress.js";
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
  const transcript = source
    ? await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, source.id), columns: { wordCount: true } })
    : undefined;
  let counts: Record<ItemSection, number> | null = null;
  if (row.status === "complete") {
    counts = { tool: 0, term: 0, argument: 0, tip: 0 };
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

// Re-run pass 2 only (re-check links, standing, assessments). Dev use.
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
  opts: { force?: boolean; requester?: string | null } = {},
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
  if (!opts.force) {
    const refused = await refusalToStart(opts.requester ?? null);
    if (refused) return { refused };
  }
  if (!source) {
    [source] = await db
      .insert(sources)
      .values({ kind: "youtube", externalId: videoId, url: canonicalUrl(videoId) })
      .returning();
  }
  const [created] = await db
    .insert(analyses)
    .values({ sourceId: source!.id, model: config.GEMINI_MODEL, status: "queued", requester: opts.requester ?? null })
    .returning();
  await enqueueAnalysis(created!.id);
  return { id: created!.id };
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

// One extracted item placed in time: what the timeline needs to plot it.
export type Moment = { id: string; section: ItemSection; name: string; seconds: number };
// The same item as its section lists it: the moment, plus the words shown for it.
// `link` is the verified page of the tool or term it names, once the web check has found one.
// `verdict` and `assessment` are the web check's reading of an argument or tip, when it has one.
// `context` is where in the video it came up (null on older analyses).
// `waiting`: the web check is still running and has not reached this item.
export type PageItem = Moment & {
  novice: string;
  context: string | null;
  link: string | null;
  verdict: string | null;
  assessment: string | null;
  waiting: boolean;
};

// The public page is addressed by the source's short public ID and shows the
// source's latest analysis, finished or not: a page can be read while its
// analysis is still being made. (If the latest run failed and an earlier one
// finished, the earlier one is shown.)
export async function loadPublicAnalysis(publicId: string) {
  const source = await db.query.sources.findFirst({ where: eq(sources.publicId, publicId) });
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
  const rows = analysis
    ? await db
        .select({
          id: analysisItems.id,
          section: analysisItems.section,
          name: analysisItems.name,
          seconds: analysisItems.timestampSeconds,
          novice: analysisItems.novice,
          context: analysisItems.context,
          link: entities.link,
          verdict: analysisItems.assessmentVerdict,
          assessment: analysisItems.assessment,
          itemChecked: analysisItems.enrichedAt,
          entityChecked: entities.enrichedAt,
          entityError: entities.enrichmentError,
        })
        .from(analysisItems)
        .leftJoin(entities, eq(analysisItems.entityId, entities.id))
        .where(eq(analysisItems.analysisId, analysis.id))
        .orderBy(analysisItems.timestampSeconds, analysisItems.section, analysisItems.position)
    : [];
  const counts: Record<ItemSection, number> = { tool: 0, term: 0, argument: 0, tip: 0 };
  for (const r of rows) counts[r.section]++;
  const progress = progressOf(analysis, counts, !!source.title);
  const moments: PageItem[] = rows.map(({ itemChecked, entityChecked, entityError, ...r }) => ({
    ...r,
    // While the web check runs, an item it has not reached yet is "waiting":
    // a tool or term with no link and no finished lookup, a take or tip not yet assessed.
    waiting: progress.checking && (r.section === "tool" || r.section === "term" ? !r.link && !entityChecked && !entityError : !itemChecked),
  }));
  // The names the summary mentions, each with the verified page the web
  // check found for it (null until it has, or when it found none).
  const named = analysis?.summaryMentions ?? [];
  const ids = named.map((m) => m.entityId).filter((id): id is string => !!id);
  const found = ids.length ? await db.select({ id: entities.id, link: entities.link }).from(entities).where(inArray(entities.id, ids)) : [];
  const linkOf = new Map(found.map((e) => [e.id, e.link]));
  const mentions: SummaryLink[] = named.map((m) => ({ text: m.text, link: (m.entityId && linkOf.get(m.entityId)) || null }));
  const costUsd = analysis?.status === "complete" ? analysisCostUsd(analysis) : null;
  return { source, analysis, counts, moments, mentions, costUsd, progress };
}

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

// One video in the library: what its row shows.
export type LibraryRow = {
  publicId: string;
  title: string;
  channel: string | null;
  durationSeconds: number | null;
  analysedAt: Date;
  // False while its analysis is still finding insights.
  complete: boolean;
  counts: Record<ItemSection, number>;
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
      sourceId: sources.id,
      publicId: sources.publicId,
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
      inArray(
        analysisItems.analysisId,
        latest.map((r) => r.analysisId),
      ),
    )
    .groupBy(analysisItems.analysisId, analysisItems.section);
  const countsOf = new Map<string, Record<ItemSection, number>>();
  for (const t of tallies) {
    const c = countsOf.get(t.analysisId) ?? { tool: 0, term: 0, argument: 0, tip: 0 };
    c[t.section] = Number(t.n);
    countsOf.set(t.analysisId, c);
  }
  return latest.map((r) => ({
    publicId: r.publicId,
    title: r.title!,
    channel: r.channel,
    durationSeconds: r.durationSeconds,
    analysedAt: r.analysedAt,
    complete: r.status === "complete",
    counts: countsOf.get(r.analysisId) ?? { tool: 0, term: 0, argument: 0, tip: 0 },
  }));
}
