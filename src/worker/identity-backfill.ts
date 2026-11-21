// Ties every existing insight to the thing it is about, and compares every
// thing not yet compared with the others (see src/analysis/identity.ts).
//   locally:     npx tsx src/worker/identity-backfill.ts
//   production:  node dist/worker/identity-backfill.js
// Costs one embedding call per 50 new things and one model call per 40 that
// have a near neighbour. Safe to run again: what is settled is left alone.
import { asc } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { analyses } from "../db/schema.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { settleIdentities } from "../analysis/identity.js";

const llm = getLlmProvider();
const all = await db.query.analyses.findMany({ columns: { id: true }, orderBy: asc(analyses.createdAt) });
let attached = 0;
let compared = 0;
let asked = 0;
let merged = 0;
let tokens = 0;
for (const a of all) {
  const r = await settleIdentities(a.id, llm);
  attached += r.attached;
  compared += r.compared;
  asked += r.asked;
  merged += r.merged;
  tokens += r.usage.totalTokens;
}
console.log(`[identity] done: ${all.length} analyses, ${attached} insights tied to a thing, ${compared} things compared, ${asked} asked about, ${merged} judged another name for a known one, ${tokens} tokens`);
await pool.end();
