// Starts a fresh analysis of videos the site already has: what the Rerun
// button on /admin does, from the command line. The earlier analysis stays
// on the page until the new one is finished. The transcript is the saved
// one, so this costs the model calls only.
//   locally:     npx tsx src/worker/rerun.ts [--links | --relink] <public id> [<public id> ...] | all
//   production:  node dist/worker/rerun.js [--links | --relink] <public id> [...] | all
// The public id is the end of the page's address: /a/<public id>.
// --links: the tools of these videos that have no link are looked up again
// now, rather than when their last lookup is six hours old.
// --relink: every tool of these videos is looked up again, linked or not
// (after a change to how links and names are found). A link that is not
// found again is kept as it was.
// The worker does the work; this only queues it, and says what it queued.
import { asc, sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { sources } from "../db/schema.js";
import { getQueue } from "../db/queue.js";
import { rerunAnalysis } from "../web/routes/analyses.js";

const relink = process.argv.includes("--relink");
const links = relink || process.argv.includes("--links");
const asked = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!asked.length) {
  console.error("Say which: one or more public ids (the end of /a/<id>), or all.");
  process.exit(1);
}
const ids = asked[0] === "all" ? (await db.select({ publicId: sources.publicId }).from(sources).orderBy(asc(sources.createdAt))).map((s) => s.publicId) : asked;
let started = 0;
for (const id of ids) {
  if (links) {
    const again = await db.execute(sql`
      update entities set enriched_at = null
      where kind = 'tool' and (link is null or ${relink}) and enriched_at is not null and id in (
        select i.entity_id from analysis_items i join analyses a on a.id = i.analysis_id join sources s on s.id = a.source_id
        where s.public_id = ${id} and i.entity_id is not null)`);
    if (again.rowCount) console.log(`[rerun] ${id}: ${again.rowCount} tools${relink ? "" : " with no link"} will be looked up again`);
  }
  const outcome = await rerunAnalysis(id);
  if (outcome === "started") started++;
  console.log(`[rerun] ${id}: ${outcome === "started" ? "queued" : outcome === "busy" ? "already being analysed, left alone" : "no such video"}`);
}
console.log(`[rerun] done: ${started} of ${ids.length} queued`);
await (await getQueue()).stop();
await pool.end();
process.exit(0);
