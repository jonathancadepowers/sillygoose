// Looks again for a page for every tool and term that has none: those never
// looked up (a run cut short), and those an earlier, stricter check left
// without one. Safe to run again; it only touches things with no link.
//   locally:     npx tsx src/worker/links-backfill.ts [most]
//   production:  node dist/worker/links-backfill.js [most]
// Costs one web-grounded model call for each.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { analyses, analysisItems, entities, sources } from "../db/schema.js";
import { getEnrichmentProvider } from "../providers/llm/index.js";
import { enrichEntity } from "../analysis/enrichment/run.js";

const most = Number(process.argv[2] ?? 2000);
const llm = getEnrichmentProvider();
const todo = (await db.query.entities.findMany({ where: and(inArray(entities.kind, ["tool", "term"]), isNull(entities.link)) })).slice(0, most);
let found = 0;
let failed = 0;
let skipped = 0;
let stop = false;
const queue = [...todo];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let entity = queue.shift(); entity && !stop; entity = queue.shift()) {
      // What a video said of it, and that video's title and description, to look it up by.
      const [seen] = await db
        .select({ novice: analysisItems.novice, lab: analysisItems.lab, title: sources.title, metadata: sources.metadata })
        .from(analysisItems)
        .innerJoin(analyses, eq(analyses.id, analysisItems.analysisId))
        .innerJoin(sources, eq(sources.id, analyses.sourceId))
        .where(eq(analysisItems.entityId, entity.id))
        .limit(1);
      // A frontier lab's model has its place on the Frontier Models page; a name no insight carries has nothing to go on.
      if (!seen || seen.lab) {
        skipped++;
        continue;
      }
      try {
        const description = typeof seen.metadata?.description === "string" ? seen.metadata.description : null;
        await enrichEntity(llm, entity, seen.novice, seen.title, description);
        const now = await db.query.entities.findFirst({ where: eq(entities.id, entity.id), columns: { link: true } });
        if (now?.link) found++;
        console.log(`[links] ${now?.link ? "found" : "none "} ${entity.name}${now?.link ? `  ${now.link}` : ""}`);
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[links] failed ${entity.name}: ${msg.slice(0, 120)}`);
        // The model's spending cap: nothing more will get through, so stop here.
        if (/spend|RESOURCE_EXHAUSTED/i.test(msg) && failed >= 5 && found === 0) stop = true;
      }
    }
  }),
);
console.log(`[links] done: ${todo.length} without a link, ${found} found, ${failed} failed, ${skipped} skipped${stop ? " (stopped: the model is refusing requests)" : ""}`);
await pool.end();
