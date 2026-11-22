// Analyses the newest videos of the channels Silly Goose follows
// (src/ingest/channels.ts). A video the site already has is left alone, so
// this is safe to run as often as wanted. (The worker does the same by
// itself every INGEST_EVERY_HOURS; this is for doing it now.)
//   locally:     npx tsx src/worker/ingest.ts [--dry] [--each N] [channel name ...]
//   production:  node dist/worker/ingest.js [--dry] [--each N] [channel name ...]
// --dry: only says what it would queue. --each N: the newest N of each
// channel (default 1). Channel names narrow it to those channels.
// The worker does the analysing; this only queues it.
import { pool } from "../db/client.js";
import { getQueue } from "../db/queue.js";
import { CHANNELS } from "../ingest/channels.js";
import { ingestNewest } from "../ingest/run.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const eachAt = args.indexOf("--each");
const each = eachAt >= 0 ? Math.max(1, Math.min(15, Number(args[eachAt + 1]) || 1)) : 1;
const names = args.filter((a, i) => !a.startsWith("--") && !(eachAt >= 0 && i === eachAt + 1)).map((n) => n.toLowerCase());
const channels = names.length ? CHANNELS.filter((c) => names.some((n) => c.name.toLowerCase().includes(n))) : CHANNELS;

const r = await ingestNewest({ each, dry, channels });
console.log(`[ingest] done: ${r.channels} channels, ${r.queued} queued, ${r.here} already here, ${r.failed} failed${dry ? " (dry run: nothing queued)" : ""}`);
if (!dry) await (await getQueue()).stop();
await pool.end();
process.exit(0);
