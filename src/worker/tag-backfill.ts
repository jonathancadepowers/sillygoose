// Gives tags to analyses made before tags existed (or whose tagging failed).
// With no argument it goes through every video's latest finished analysis,
// one at a time, so each sees the tags the ones before it settled on. With a
// page's public id (as in /a/<id>) it does that video alone.
//   locally:     npx tsx src/worker/tag-backfill.ts [public id]
//   production:  node dist/worker/tag-backfill.js [public id]
// Costs one model call per video. Insights that already have tags are left
// alone, so it is safe to run again.
import { asc, desc, eq } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { analyses, sources } from "../db/schema.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { tagAnalysis } from "../analysis/tags.js";

const only = process.argv[2];
const videos = only
  ? await db.query.sources.findMany({ where: eq(sources.publicId, only) })
  : await db.query.sources.findMany({ orderBy: asc(sources.createdAt) });
if (only && !videos.length) throw new Error(`No video with the id ${only}.`);

const llm = getLlmProvider();
let tokens = 0;
let failed = 0;
for (const video of videos) {
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, video.id), orderBy: desc(analyses.createdAt) });
  if (!analysis || analysis.status !== "complete") {
    console.log(`[tags] ${video.publicId}: no finished analysis, skipped`);
    continue;
  }
  try {
    const { usage, ...counts } = await tagAnalysis(analysis.id, llm, video.title);
    tokens += usage.totalTokens;
    console.log(`[tags] ${video.publicId}:`, JSON.stringify(counts));
  } catch (err) {
    failed++;
    console.warn(`[tags] ${video.publicId} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[tags] done: ${videos.length} videos, ${failed} failed, ${tokens} tokens`);
await pool.end();
