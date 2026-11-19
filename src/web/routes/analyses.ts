import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, sources, type ItemSection } from "../../db/schema.js";
import { enqueueAnalysis, enqueueEnrichment } from "../../db/queue.js";
import { loadEntities } from "../../analysis/enrichment/run.js";
import { config } from "../../config.js";
import { canonicalUrl, parseYouTubeId } from "../../analysis/youtube.js";

export const analysesApi = new Hono();

// Find-or-create a source and a usable analysis for it, then redirect to its page.
// A completed analysis for the same video is reused; a running one is joined.
analysesApi.post("/analyze", async (c) => {
  const body = await c.req.parseBody();
  const input = String(body.url ?? "");
  const videoId = parseYouTubeId(input);
  if (!videoId) return c.text("That doesn't look like a YouTube URL or video ID.", 400);

  const force = body.force === "1";
  const id = await findOrCreateAnalysis(videoId, { force });
  return c.redirect(`/dev/a/${id}`);
});

analysesApi.get("/api/analyses/:id", async (c) => {
  const row = await db.query.analyses.findFirst({ where: eq(analyses.id, c.req.param("id")) });
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json({
    id: row.id,
    status: row.status,
    error: row.error,
    model: row.model,
    enrichmentStatus: row.enrichmentStatus,
    enrichmentError: row.enrichmentError,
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
  return c.redirect(`/dev/a/${id}`);
});

export async function findOrCreateAnalysis(videoId: string, opts: { force?: boolean } = {}): Promise<string> {
  let source = await db.query.sources.findFirst({
    where: and(eq(sources.kind, "youtube"), eq(sources.externalId, videoId)),
  });
  if (!source) {
    [source] = await db
      .insert(sources)
      .values({ kind: "youtube", externalId: videoId, url: canonicalUrl(videoId) })
      .returning();
  }
  if (!opts.force) {
    const existing = await db.query.analyses.findFirst({
      where: eq(analyses.sourceId, source!.id),
      orderBy: desc(analyses.createdAt),
    });
    if (existing && existing.status !== "failed") return existing.id;
  }
  const [created] = await db
    .insert(analyses)
    .values({ sourceId: source!.id, model: config.GEMINI_MODEL, status: "queued" })
    .returning();
  await enqueueAnalysis(created!.id);
  return created!.id;
}

export async function loadAnalysisPage(id: string) {
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, id) });
  if (!analysis) return null;
  const source = (await db.query.sources.findFirst({ where: eq(sources.id, analysis.sourceId) }))!;
  const items = await db.query.analysisItems.findMany({
    where: eq(analysisItems.analysisId, id),
    orderBy: [analysisItems.section, analysisItems.position],
  });
  const entityMap = await loadEntities(items.map((i) => i.entityId).filter((id): id is string => !!id));
  return { analysis, source, items, entityMap };
}

// One extracted item placed in time: what the timeline needs to plot it.
export type Moment = { id: string; section: ItemSection; name: string; seconds: number };

// The public page is addressed by the source's short public ID and shows the
// most recent completed analysis of it (falling back to the latest run of any
// status, so an in-progress source still has a page).
export async function loadPublicAnalysis(publicId: string) {
  const source = await db.query.sources.findFirst({ where: eq(sources.publicId, publicId) });
  if (!source) return null;
  const analysis =
    (await db.query.analyses.findFirst({
      where: and(eq(analyses.sourceId, source.id), eq(analyses.status, "complete")),
      orderBy: desc(analyses.createdAt),
    })) ??
    (await db.query.analyses.findFirst({ where: eq(analyses.sourceId, source.id), orderBy: desc(analyses.createdAt) })) ??
    null;
  // Every extracted item with the moment it comes up in the source, in time
  // order. The timeline plots these, and the count chips are tallied from the
  // same rows so the two can never disagree.
  const moments: Moment[] =
    analysis?.status === "complete"
      ? await db
          .select({
            id: analysisItems.id,
            section: analysisItems.section,
            name: analysisItems.name,
            seconds: analysisItems.timestampSeconds,
          })
          .from(analysisItems)
          .where(eq(analysisItems.analysisId, analysis.id))
          .orderBy(analysisItems.timestampSeconds, analysisItems.section, analysisItems.position)
      : [];
  const counts: Record<ItemSection, number> = { tool: 0, term: 0, argument: 0, tip: 0 };
  for (const m of moments) counts[m.section]++;
  return { source, analysis, counts, moments };
}
