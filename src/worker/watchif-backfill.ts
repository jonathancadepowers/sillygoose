// Writes the tl;dr box's "Only watch this video if…" line (src/analysis/watchIf.ts)
// for finished analyses made on one day that have none yet. Only that day: the
// line is for videos analysed from 2026-12-02 on, and older videos are left
// without it on purpose.
//   locally:     npx tsx src/worker/watchif-backfill.ts [YYYY-MM-DD]
//   production:  node dist/worker/watchif-backfill.js [YYYY-MM-DD]
// The day runs midnight to midnight in Chicago, the site's home time (default 2026-12-02).
// Costs one short model call per video. Safe to run again.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { writeWatchIf } from "../analysis/watchIf.js";

const day = process.argv[2] ?? "2026-12-02";
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Not a day: ${day}`);
const rows = (
  await db.execute(sql`
    select a.id, s.public_id, s.title, s.channel_name
    from analyses a join sources s on s.id = a.source_id
    where a.status = 'complete'
      and a.watch_if is null
      and a.created_at >= (${day}::date::timestamp at time zone 'America/Chicago')
      and a.created_at < ((${day}::date + 1)::timestamp at time zone 'America/Chicago')
      and a.id = (select x.id from analyses x where x.source_id = a.source_id and x.status = 'complete' order by x.created_at desc limit 1)
    order by a.created_at`)
).rows as { id: string; public_id: string; title: string | null; channel_name: string | null }[];

const llm = getLlmProvider();
let tokens = 0;
let failed = 0;
for (const r of rows) {
  try {
    const { usage, written } = await writeWatchIf(r.id, llm, { title: r.title, channel: r.channel_name });
    tokens += usage.totalTokens;
    console.log(`[watch-if] ${r.public_id}: ${written ? "written" : "not written"} (${r.title})`);
  } catch (err) {
    failed++;
    console.warn(`[watch-if] ${r.public_id} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[watch-if] done: ${rows.length} videos, ${failed} failed, ${tokens} tokens`);
await pool.end();
