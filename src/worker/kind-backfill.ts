// Says of every tool the site holds whether it is a product, an AI model or a
// company, for the tools extracted before that was asked (kind is null).
// One model call per 80 names; safe to run again (it only fills what is empty).
//   locally:     npx tsx src/worker/kind-backfill.ts [--companies]
//   production:  node dist/worker/kind-backfill.js [--companies]
// --companies: asks again about everything now marked a company (after the
// rule for telling a company from its product changed).
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "../db/client.js";
import { getLlmProvider } from "../providers/llm/index.js";
import { isFrontier } from "../web/frontierModels.js";

const Kinds = z.object({ items: z.array(z.object({ n: z.number(), kind: z.enum(["product", "model", "company"]) })) });
const jsonSchema = (() => {
  const j = z.toJSONSchema(Kinds, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();
const SYSTEM = `You are shown a numbered list of things named in videos about AI and technology, each with a short description. Say what sort of thing each is.

- model: an AI model itself, from any maker (GPT-6.2 Sol, Kimi K3.1 Pro, DeepSeek R1, Qwen, Flux, Whisper, a named open-weights model).
- company: a company, lab or organization itself (Anthropic, NVIDIA, a university).
- product: everything else a person uses: an app, a service, a library, a framework, a device, a benchmark, including the apps built around a model (ChatGPT, Claude Code).

When a name is both a company and the product it makes (Lovable, Cursor, Notion, Midjourney, Perplexity), it is a product: company is only for an organization named as an organization, one that makes several things or none a viewer would use (Anthropic, NVIDIA, Microsoft, a university).

Answer for every number, once. Return only JSON matching the schema.`;

// First, the models a frontier lab makes that are not of its main line (Whisper, an image
// model): no longer listed under Frontier models, and marked as the models they are.
const labbed = ((await db.execute(sql`select distinct name, lab from analysis_items where lab is not null`)) as unknown as { rows: { name: string; lab: string }[] }).rows;
let moved = 0;
for (const r of labbed.filter((x) => !isFrontier(x.lab, x.name))) {
  const done = await db.execute(sql`update analysis_items set lab = null, kind = 'model', company = false where lab = ${r.lab} and name = ${r.name}`);
  moved += done.rowCount ?? 0;
  console.log(`[kind] not a frontier model: ${r.name}`);
}
await db.execute(sql`update analysis_items set kind = 'model' where lab is not null and kind is null`);
// And the other way: a main-line model left without its lab (an earlier run of this was too strict).
const loose = ((await db.execute(sql`select distinct name from analysis_items where section = 'tool' and lab is null and kind = 'model'`)) as unknown as { rows: { name: string }[] }).rows;
const FAMILY: [string, RegExp][] = [["openai", /\bgpt\b|(^|\s)o\d/i], ["anthropic", /\bclaude\b/i], ["google", /\bgemini\b/i]];
for (const r of loose) {
  const lab = FAMILY.find(([id, word]) => word.test(r.name) && isFrontier(id, r.name))?.[0];
  if (!lab) continue;
  await db.execute(sql`update analysis_items set lab = ${lab} where section = 'tool' and lab is null and kind = 'model' and name = ${r.name}`);
  console.log(`[kind] a frontier model after all: ${r.name}`);
}
console.log(`[kind] ${moved} insights moved out of Frontier models`);

if (process.argv.includes("--companies")) {
  const again = await db.execute(sql`update analysis_items set kind = null, company = null where section = 'tool' and lab is null and kind = 'company'`);
  console.log(`[kind] ${again.rowCount ?? 0} insights marked company will be asked about again`);
}
const rows = ((await db.execute(sql`
  select lower(name) as key, max(name) as name, max(novice) as novice
  from analysis_items where section = 'tool' and lab is null and kind is null
  group by lower(name) order by 1`)) as unknown as { rows: { key: string; name: string; novice: string }[] }).rows;
const llm = getLlmProvider();
let tokens = 0;
let set = 0;
for (let at = 0; at < rows.length; at += 80) {
  const batch = rows.slice(at, at + 80);
  try {
    const res = await llm.generateStructured({ system: SYSTEM, user: batch.map((r, i) => `${i + 1}. ${r.name}: ${r.novice.slice(0, 160)}`).join("\n"), schema: Kinds, jsonSchema, thinking: "low" });
    tokens += res.usage.totalTokens;
    for (const a of res.data.items) {
      const r = batch[a.n - 1];
      if (!r) continue;
      const done = await db.execute(sql`update analysis_items set kind = ${a.kind}, company = ${a.kind === "company"} where section = 'tool' and lab is null and kind is null and lower(name) = ${r.key}`);
      set += done.rowCount ?? 0;
    }
    console.log(`[kind] ${Math.min(at + 80, rows.length)} of ${rows.length} names`);
  } catch (err) {
    console.warn(`[kind] a batch failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
console.log(`[kind] done: ${rows.length} names, ${set} insights marked, ${tokens} tokens`);
await pool.end();
process.exit(0);
