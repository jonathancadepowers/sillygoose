// Shortens every explanation that is too long for two lines of the page, in
// every analysis (see src/analysis/shorten.ts).
//   locally:     npx tsx src/worker/shorten-backfill.ts
//   production:  node dist/worker/shorten-backfill.js
// Costs one model call per analysis that has any. Safe to run again.
import { asc } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { analyses } from "../db/schema.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { shortenLong } from "../analysis/shorten.js";

const llm = getLlmProvider();
const all = await db.query.analyses.findMany({ columns: { id: true }, orderBy: asc(analyses.createdAt) });
let long = 0;
let rewritten = 0;
let cut = 0;
let tokens = 0;
for (const a of all) {
  const r = await shortenLong(a.id, llm);
  long += r.long;
  rewritten += r.rewritten;
  cut += r.cut;
  tokens += r.usage.totalTokens;
}
console.log(`[shorten] done: ${all.length} analyses, ${long} too long, ${rewritten} rewritten, ${cut} cut, ${tokens} tokens`);
await pool.end();
