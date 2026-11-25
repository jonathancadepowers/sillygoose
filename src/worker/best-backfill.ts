// Chooses the Best Three Moments (src/analysis/best.ts) for finished analyses
// made on or after a day that have none yet. The box is only for videos
// analysed from 2026-11-25 on; older videos are left without it on purpose.
//   locally:     npx tsx src/worker/best-backfill.ts [YYYY-MM-DD]
//   production:  node dist/worker/best-backfill.js [YYYY-MM-DD]
// The day is midnight in Chicago, the site's home time (default 2026-11-25).
// Costs one model call per video, about a cent. Safe to run again.
// Then any "why" line over the length limit (WHY_MAX) in those days' picks is rewritten to fit.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { pickBestMoments, tightenBestWhy, WHY_MAX } from "../analysis/best.js";

const day = process.argv[2] ?? "2026-11-25";
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Not a day: ${day}`);
const rows = (
  await db.execute(sql`
    select a.id, s.public_id, s.title, s.channel_name
    from analyses a join sources s on s.id = a.source_id
    where a.status = 'complete'
      and a.created_at >= (${day}::date::timestamp at time zone 'America/Chicago')
      and not exists (select 1 from best_moments b where b.analysis_id = a.id)
      and a.id = (select x.id from analyses x where x.source_id = a.source_id and x.status = 'complete' order by x.created_at desc limit 1)
    order by a.created_at`)
).rows as { id: string; public_id: string; title: string | null; channel_name: string | null }[];

const llm = getLlmProvider();
let tokens = 0;
let failed = 0;
for (const r of rows) {
  try {
    const { usage, kept } = await pickBestMoments(r.id, llm, { title: r.title, channel: r.channel_name });
    tokens += usage.totalTokens;
    console.log(`[best] ${r.public_id}: ${kept ? "chosen" : "not chosen"} (${r.title})`);
  } catch (err) {
    failed++;
    console.warn(`[best] ${r.public_id} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[best] done: ${rows.length} videos, ${failed} failed, ${tokens} tokens`);

const withPicks = (
  await db.execute(sql`
    select distinct a.id, s.public_id from best_moments b join analyses a on a.id = b.analysis_id join sources s on s.id = a.source_id
    where a.created_at >= (${day}::date::timestamp at time zone 'America/Chicago')`)
).rows as { id: string; public_id: string }[];
for (const r of withPicks) {
  try {
    const t = await tightenBestWhy(r.id, llm);
    if (t.long) console.log(`[best] ${r.public_id}: ${t.long} over ${WHY_MAX} characters, ${t.fixed} rewritten`);
  } catch (err) {
    console.warn(`[best] ${r.public_id} tightening failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
await pool.end();
