// Puts the channels the first issue of the report was built from (src/ingest/channels.ts) on the
// list of followed channels kept at /admin. Only fills in what is missing: a channel already on the
// list, or taken off it since, is left as it is. Safe to run more than once.
//   locally:     npx tsx src/worker/channels-seed.ts
//   production:  node dist/worker/channels-seed.js
import { pool } from "../db/client.js";
import { loadChannels, seedChannels } from "../ingest/followed.js";

const added = await seedChannels();
const all = await loadChannels();
console.log(`[channels] ${added} added; ${all.filter((c) => c.active).length} followed, ${all.filter((c) => !c.active).length} taken off`);
await pool.end();
process.exit(0);
