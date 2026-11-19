import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, sources } from "../../db/schema.js";
import { enqueueAnalysis } from "../../db/queue.js";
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
  return c.json({ id: row.id, status: row.status, error: row.error, model: row.model });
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
  return { analysis, source, items };
}
