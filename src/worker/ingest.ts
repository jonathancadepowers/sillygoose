// Looks at the channels Silly Goose follows (the list at /admin: src/ingest/followed.ts) and
// queues every video published since each was first followed that the site
// does not have. A video already here is left alone, so this is safe to run
// as often as wanted. (The worker does the same by itself every
// INGEST_EVERY_HOURS; this is for doing it now.)
//   locally:     npx tsx src/worker/ingest.ts [--dry] [--most N] [channel name ...]
//   production:  node dist/worker/ingest.js [--dry] [--most N] [channel name ...]
// --dry: only says what it would queue. --most N: queue at most N new videos
// in all (default 30). Channel names narrow it to those channels.
// The worker does the analysing; this only queues it.
import { pool } from "../db/client.js";
import { getQueue } from "../db/queue.js";
import { loadFollowed } from "../ingest/followed.js";
import { ingestNewest } from "../ingest/run.js";
import { recordCheck } from "../ingest/checks.js";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const mostAt = args.indexOf("--most");
const most = mostAt >= 0 ? Math.max(0, Math.min(200, Number(args[mostAt + 1]) || 0)) : undefined;
const names = args.filter((a, i) => !a.startsWith("--") && !(mostAt >= 0 && i === mostAt + 1)).map((n) => n.toLowerCase());
const followed = await loadFollowed();
const channels = names.length ? followed.filter((c) => names.some((n) => c.name.toLowerCase().includes(n))) : followed;

const startedAt = new Date();
const r = await ingestNewest({ dry, channels, most });
// A look run by hand is recorded too (/admin/checks), unless it was only a dry run.
if (!dry) await recordCheck("manual", startedAt, r);
console.log(`[ingest] done: ${r.channels} channels, ${r.queued} queued, ${r.retried} tried again, ${r.here} already here, ${r.shorts} Shorts passed over, ${r.brief ?? 0} under two minutes passed over, ${r.held} held for the next look, ${r.failed} channels failed${dry ? " (dry run: nothing queued)" : ""}`);
if (!dry) await (await getQueue()).stop();
await pool.end();
process.exit(0);
