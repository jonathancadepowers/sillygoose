// Gives tags to an analysis made before tags existed (or whose tagging
// failed). Usage: npx tsx scripts/tag-analysis.ts <public id of the page>
// Costs one model call. Insights that already have tags are left alone.
import { desc, eq } from "drizzle-orm";
import { db, pool } from "../src/db/client.js";
import { analyses, sources } from "../src/db/schema.js";
import { getLlmProvider } from "../src/providers/llm/index.js";
import { tagAnalysis } from "../src/analysis/tags.js";

const publicId = process.argv[2];
if (!publicId) throw new Error("Give the page's public id, as in /a/<id>.");
const source = await db.query.sources.findFirst({ where: eq(sources.publicId, publicId) });
if (!source) throw new Error(`No video with the id ${publicId}.`);
const analysis = await db.query.analyses.findFirst({ where: eq(analyses.sourceId, source.id), orderBy: desc(analyses.createdAt) });
if (!analysis || analysis.status !== "complete") throw new Error("That video has no finished analysis.");
const { usage, ...counts } = await tagAnalysis(analysis.id, getLlmProvider(), source.title);
console.log(counts, `${usage.totalTokens} tokens`);
await pool.end();
