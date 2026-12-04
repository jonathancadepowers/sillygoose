// Writes a new issue of Field Notes for a window of days and saves it as a draft, which only an
// administrator can open until it is published from /admin/drafts. Nothing is committed or deployed:
// the draft is in the database, and its page opens as soon as this has finished. The same is done
// by the button on /admin/drafts (the worker runs it as a job); this is the command for doing it by hand.
//   locally:     npx tsx src/worker/edition-write.ts <from> <to> [model]
//   production:  heroku run -a sillygoose "node dist/worker/edition-write.js <from> <to> [model]"
// <from> and <to> are days (2026-11-20), in UTC, both included. [model] is the Claude model that
// writes it (its API name, like claude-opus-5-5); with none, Claude Fable 5.2, which wrote Issue 01.
// Needs ANTHROPIC_API_KEY. Every run makes a new draft at a new address, whatever exists already.
// What goes to the model, and how its draft is checked: src/edition/job.ts and write.ts.
import { config, isProduction } from "../config.js";
import { pool } from "../db/client.js";
import { dayOf } from "../edition/gather.js";
import { writeEdition } from "../edition/run.js";

const usd = (n: number | null): string => (n == null ? "unknown (no price on file for this model)" : `$${n.toFixed(2)}`);

// Stops with the reason as the last line, having saved nothing.
async function fail(why: string): Promise<never> {
  console.error(`Nothing was saved: ${why}`);
  await pool.end();
  process.exit(1);
}

const [fromArg, toArg, modelArg] = process.argv.slice(2);
const from = dayOf(fromArg);
const to = dayOf(toArg);
if (!fromArg || !toArg) await fail("say the window: <from> <to>, as days like 2026-11-20 2026-12-03, and optionally the model.");
if (!from) await fail(`"${fromArg}" is not a day. Write it like 2026-11-20.`);
if (!to) await fail(`"${toArg}" is not a day. Write it like 2026-12-03.`);
if (to! < from!) await fail(`the window ends (${to}) before it starts (${from}).`);

const made = await writeEdition({ from: from!, to: to!, model: modelArg, say: (line) => console.log(line) });
if (!made.ok) {
  for (const p of made.problems) console.error(`  - ${p}`);
  if (made.costUsd != null || made.problems.length) console.error(`Spent: ${usd(made.costUsd)}.`);
  await fail(made.why);
}
const { slug, data, model, done } = made as Extract<typeof made, { ok: true }>;
const origin = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : `http://localhost:${config.PORT}`;
console.log("");
console.log(`Draft saved: ${origin}/report/${slug}`);
console.log(`Videos: ${data.videos.length}. Channels: ${data.channels.filter((c) => c.videos > 0).length} of ${data.channels.length} followed.`);
if (data.missing.length) {
  console.log(`Left out (in the window, not analysed): ${data.missing.length}`);
  for (const m of data.missing) console.log(`  - ${m.channel}: ${m.title} (${m.why})`);
} else console.log("Left out: none.");
console.log(`Model: ${model.name} (${model.id}).`);
console.log(`Cost: ${usd(done.costUsd)} (${done.usage.input_tokens + (done.usage.cache_read_input_tokens ?? 0) + (done.usage.cache_creation_input_tokens ?? 0)} tokens in, ${done.usage.output_tokens} out${done.rounds > 1 ? ", sent back once to be put right" : ""}).`);
await pool.end();
