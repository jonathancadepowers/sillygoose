// Chooses the personas a video is for, the tl;dr box's chips (src/analysis/personas.ts),
// for finished analyses made on one day that have not been through it yet. Only
// that day: the chips are for videos analysed from 2026-12-02 on, and older
// videos are left without them on purpose. Each video is tagged on its most
// recent complete analysis.
//   locally:     npx tsx src/worker/persona-backfill.ts [YYYY-MM-DD]
//   production:  node dist/worker/persona-backfill.js [YYYY-MM-DD]
// The day runs midnight to midnight in Chicago, the site's home time (default 2026-12-02).
// Costs one short model call per video. Safe to run again: a video already
// tagged (even with no personas) keeps what it has; one that failed is tried again.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { PERSONAS, tagPersonas } from "../analysis/personas.js";

const day = process.argv[2] ?? "2026-12-02";
if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Not a day: ${day}`);
const rows = (
  await db.execute(sql`
    select a.id, s.public_id, s.title, s.channel_name
    from analyses a join sources s on s.id = a.source_id
    where a.status = 'complete'
      and a.personas is null
      and a.created_at >= (${day}::date::timestamp at time zone 'America/Chicago')
      and a.created_at < ((${day}::date + 1)::timestamp at time zone 'America/Chicago')
      and a.id = (select x.id from analyses x where x.source_id = a.source_id and x.status = 'complete' order by x.created_at desc limit 1)
    order by a.created_at`)
).rows as { id: string; public_id: string; title: string | null; channel_name: string | null }[];

const llm = getLlmProvider();
const chip = new Map(PERSONAS.map((p) => [p.id, p.name]));
let tokens = 0;
let failed = 0;
let none = 0;
for (const r of rows) {
  try {
    const { usage, personas } = await tagPersonas(r.id, llm, { title: r.title, channel: r.channel_name });
    tokens += usage.totalTokens;
    if (!personas) failed++;
    else if (personas.length === 0) none++;
    console.log(`[personas] ${r.public_id}: ${personas ? personas.map((id) => chip.get(id)).join(", ") || "none" : "not chosen"} (${r.title})`);
  } catch (err) {
    failed++;
    console.warn(`[personas] ${r.public_id} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[personas] done: ${rows.length} videos, ${none} for no persona, ${failed} failed (run again to retry them), ${tokens} tokens`);
await pool.end();
