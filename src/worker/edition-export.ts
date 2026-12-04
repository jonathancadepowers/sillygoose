// Writes out everything the followed channels published in a window, as one
// JSON document: the raw material of a report. Read-only.
//   locally:     npx tsx src/worker/edition-export.ts <from> <to>
//   production:  node dist/worker/edition-export.js <from> <to>
// <from> and <to> are days (2026-11-16), in UTC, both included. What is in,
// and how, is in src/edition/gather.ts.
// The JSON is printed between two marker lines, so it can be cut out of a log.
import { pool } from "../db/client.js";
import { gatherWindow } from "../edition/gather.js";

const [from, to] = process.argv.slice(2);
if (!from || !to || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
  console.error("Say the window: <from> <to>, as days like 2026-11-16.");
  process.exit(1);
}
const out = await gatherWindow(from, to);
// Written out in full before leaving: a long document is still on its way down the pipe when the last line of code runs.
const text = `-----BEGIN EDITION DATA-----\n${JSON.stringify(out)}\n-----END EDITION DATA-----\n`;
await new Promise<void>((done) => process.stdout.write(text, () => done()));
await pool.end();
process.exitCode = 0;
