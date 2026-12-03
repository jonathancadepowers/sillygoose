// Gives chapters (src/analysis/chapters.ts) to the videos analysed on one day
// that have none yet: the maker's YouTube chapters where the description has
// them, otherwise the model's, written from the same request the analysis read.
//   locally:     npx tsx src/worker/chapters-backfill.ts YYYY-MM-DD
//   production:  node dist/worker/chapters-backfill.js YYYY-MM-DD
// The day runs midnight to midnight in Chicago, the site's home time. Only that
// day's videos are touched. At most one model call per video, for those without
// YouTube chapters. Safe to run again: a video that has chapters is skipped.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { describeLinks } from "../analysis/links.js";
import { extractionUserPrompt, formatTranscript } from "../analysis/prompts.js";
import { modelNamesForSpelling } from "../web/frontierModels.js";
import { knownNames } from "../analysis/pipeline.js";
import { findChapters, saveChapters } from "../analysis/chapters.js";
import type { TranscriptSegment } from "../db/schema.js";

const day = process.argv[2];
if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Give the day as YYYY-MM-DD, not ${day ?? "nothing"}`);
const rows = (
  await db.execute(sql`
    select a.id, s.public_id, s.title, s.channel_name, s.duration_seconds, s.metadata->>'description' as description, t.segments
    from analyses a
      join sources s on s.id = a.source_id
      join transcripts t on t.source_id = s.id
    where a.status = 'complete'
      and a.chapters is null
      and a.completed_at >= (${day}::date::timestamp at time zone 'America/Chicago')
      and a.completed_at < ((${day}::date + 1)::timestamp at time zone 'America/Chicago')
      and a.id = (select x.id from analyses x where x.source_id = a.source_id and x.status = 'complete' order by x.created_at desc limit 1)
    order by a.completed_at`)
).rows as { id: string; public_id: string; title: string | null; channel_name: string | null; duration_seconds: number | null; description: string | null; segments: TranscriptSegment[] }[];

const llm = getLlmProvider();
const known = await knownNames();
let tokens = 0;
let failed = 0;
for (const r of rows) {
  try {
    const described = r.description?.trim() ? await describeLinks(r.description) : null;
    const user = extractionUserPrompt({ title: r.title, channel: r.channel_name, transcript: formatTranscript(r.segments), description: described, modelNames: modelNamesForSpelling(), knownNames: known });
    const found = await findChapters({ llm, user, description: r.description, duration: r.duration_seconds ?? 0 });
    tokens += found.usage?.totalTokens ?? 0;
    await saveChapters(r.id, found.chapters);
    console.log(`[chapters] ${r.public_id}: ${found.chapters?.length ?? 0} from ${found.from} (${r.title})`);
  } catch (err) {
    failed++;
    console.warn(`[chapters] ${r.public_id} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[chapters] done: ${rows.length} videos, ${failed} failed, ${tokens} tokens`);
await pool.end();
