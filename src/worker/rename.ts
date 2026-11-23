// Sets the name a tool or term is shown by, from the command line: what the
// admin Names page does. The old name is kept as a nickname, so videos that
// said it the old way still count as the same thing.
//   locally:     npx tsx src/worker/rename.ts <tool|term> "<name now>" "<name it should have>"
//   production:  node dist/worker/rename.js <tool|term> "<name now>" "<name it should have>"
import { and, eq, ilike } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { entities } from "../db/schema.js";
import { renameThing } from "../web/names.js";

const [kind, from, to] = process.argv.slice(2);
if ((kind !== "tool" && kind !== "term") || !from || !to) {
  console.error('Say: <tool|term> "<name now>" "<name it should have>"');
  process.exit(1);
}
const found = await db.select({ id: entities.id, name: entities.name, sameAs: entities.sameAs }).from(entities).where(and(eq(entities.kind, kind), ilike(entities.name, from.replace(/[\\%_]/g, (ch) => `\\${ch}`))));
if (!found.length) console.log(`[rename] no ${kind} is called "${from}"`);
for (const e of found) {
  const now = await renameThing(e.id, to);
  console.log(`[rename] "${e.name}" ${now ? `is now shown as "${to}"` : "could not be renamed"}`);
}
await pool.end();
process.exit(0);
