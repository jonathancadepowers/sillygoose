// Writes a new issue of Field Notes for a window of days and saves it as a draft, which only an
// administrator can open until it is published from /admin/drafts. Nothing is committed or deployed:
// the draft is in the database, and its page opens as soon as this has finished.
//   locally:     npx tsx src/worker/edition-write.ts <from> <to> [model]
//   production:  heroku run -a sillygoose "node dist/worker/edition-write.js <from> <to> [model]"
// <from> and <to> are days (2026-11-20), in UTC, both included. [model] is the Claude model that
// writes it (its API name, like claude-opus-5-5); with none, Claude Fable 5.2, which wrote Issue 01.
// Needs ANTHROPIC_API_KEY. Every run makes a new draft at a new address, whatever exists already.
// What goes to the model, and how its draft is checked: src/edition/job.ts and write.ts.
import Anthropic from "@anthropic-ai/sdk";
import { config, isProduction } from "../config.js";
import { pool } from "../db/client.js";
import { dayOf, gatherWindow } from "../edition/gather.js";
import { writeIssue, type Ask } from "../edition/job.js";
import { DEFAULT_MODEL } from "../edition/write.js";
import { saveDraft } from "../web/editionDrafts.js";
import { notesOf } from "../web/editionNotes.js";
import { reviewOf } from "../web/editionReview.js";
import { editions } from "../web/editions.js";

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
if (!config.ANTHROPIC_API_KEY) await fail("ANTHROPIC_API_KEY is not set, so no model can be asked to write it.");

const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });
const modelId = (modelArg ?? DEFAULT_MODEL).trim();
// The model's own name ("Claude Fable 5.2") for the method notes, and how long an answer it may give.
let model: { id: string; name: string; most: number };
try {
  const info = await client.models.retrieve(modelId);
  model = { id: info.id, name: info.display_name, most: Math.min(128_000, info.max_tokens ?? 64_000) };
} catch (err) {
  await fail(err instanceof Anthropic.NotFoundError ? `there is no Claude model called "${modelId}".` : `Anthropic's API could not be reached to look up "${modelId}": ${(err as Error).message}`);
}

const data = await gatherWindow(from!, to!);
if (!data.videos.length) await fail(`no analysed video from a followed channel was published between ${from} and ${to}.`);

// What the editor said about the issues already published, and the newest of them as the example.
const published = (await editions()).filter((e) => e.status === "published");
const earlier = await Promise.all(published.map(async (e) => ({ edition: { ...e, notes: await notesOf(e) }, review: await reviewOf(e.slug) })));

const ask: Ask = async ({ system, messages }) => {
  // Streamed: an issue is a long answer, and the model may think for some minutes first.
  const stream = client.messages.stream({ model: model!.id, max_tokens: model!.most, system, messages, cache_control: { type: "ephemeral" } });
  const done = await stream.finalMessage();
  const text = done.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return { text, usage: done.usage, stop: done.stop_reason };
};

console.log(`Window: ${from} to ${to}. ${data.videos.length} videos from ${data.channels.filter((c) => c.videos > 0).length} channels.`);
let outcome: Awaited<ReturnType<typeof writeIssue>>;
try {
  outcome = await writeIssue({ data, model: model!, ask, example: earlier[0]?.edition ?? null, earlier: earlier.map((e) => ({ edition: e.edition, review: e.review })), say: (line) => console.log(line) });
} catch (err) {
  await fail(`the writing failed: ${err instanceof Anthropic.APIError ? `Anthropic's API said ${err.status ?? "nothing"}: ${err.message}` : (err as Error).message}`);
}
if (!outcome!.ok) {
  for (const p of outcome!.problems) console.error(`  - ${p}`);
  console.error(`Spent: ${usd(outcome!.costUsd)}.`);
  await fail(`the checking failed: ${outcome!.why}.`);
}
const done = outcome! as Extract<typeof outcome, { ok: true }>;

const slug = await saveDraft({ window: { from: from!, to: to! }, model: model!.id, costUsd: done.costUsd, content: done.edition });
const origin = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : `http://localhost:${config.PORT}`;
console.log("");
console.log(`Draft saved: ${origin}/report/${slug}`);
console.log(`Videos: ${data.videos.length}. Channels: ${data.channels.filter((c) => c.videos > 0).length} of ${data.channels.length} followed.`);
if (data.missing.length) {
  console.log(`Left out (in the window, not analysed): ${data.missing.length}`);
  for (const m of data.missing) console.log(`  - ${m.channel}: ${m.title} (${m.why})`);
} else console.log("Left out: none.");
console.log(`Model: ${model!.name} (${model!.id}).`);
console.log(`Cost: ${usd(done.costUsd)} (${done.usage.input_tokens + (done.usage.cache_read_input_tokens ?? 0) + (done.usage.cache_creation_input_tokens ?? 0)} tokens in, ${done.usage.output_tokens} out${done.rounds > 1 ? ", sent back once to be put right" : ""}).`);
await pool.end();
