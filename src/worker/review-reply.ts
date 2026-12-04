// The model's reply to the editor's review of an edition (src/web/editionReview.ts).
// Run from the Claude Code session that wrote the edition, like the answers to notes.
//   see the review:   review-reply.ts <slug>      (with every note on the edition: the reply takes those into account too)
//   reply to it:      review-reply.ts <slug> <base64 of JSON>
// The JSON is {"reply": "..."}: paragraphs parted by a blank line. When the editor's answers had
// obvious typos, also {"fixed": ["<each answer, put right>", ...], "fixes": ["was -> now", ...]},
// with one entry in "fixed" for every answer, in order (unchanged ones as they were).
//   locally:     npx tsx src/worker/review-reply.ts ...
//   production:  node dist/worker/review-reply.js ...
import { pool } from "../db/client.js";
import { editionBySlug } from "../web/editions.js";
import { notesOf } from "../web/editionNotes.js";
import { answerReview, reviewOf } from "../web/editionReview.js";

const [slug, packed] = process.argv.slice(2);
const edition = slug ? await editionBySlug(slug) : null;
let ok = true;
if (!edition) {
  console.error("Say which edition: its slug, like 2026-11-20.");
  ok = false;
} else if (!packed) {
  const review = await reviewOf(edition.slug);
  // The reply is to the whole of what the editor said about the edition: the survey, and every
  // note argued out on the page. So the notes are given here too, in full.
  const notes = (await notesOf(edition)).map((n) => ({ where: n.where, quote: n.quote, turns: n.turns.map((t) => ({ who: t.who, text: t.text })) }));
  console.log(JSON.stringify(review ? { waiting: !review.reply, answers: review.answers, reply: review.reply, notes } : { review: null, notes }, null, 1));
} else {
  let said: { reply?: unknown; fixed?: unknown; fixes?: unknown } = {};
  try {
    said = JSON.parse(Buffer.from(packed, "base64").toString("utf8"));
  } catch {
    said = {};
  }
  const reply = typeof said.reply === "string" ? said.reply.trim() : "";
  const fixed = Array.isArray(said.fixed) && said.fixed.every((f) => typeof f === "string") ? (said.fixed as string[]) : undefined;
  const fixes = Array.isArray(said.fixes) ? said.fixes.filter((f): f is string => typeof f === "string") : [];
  if (!reply) {
    console.error("No reply was given.");
    ok = false;
  } else if (await answerReview(edition.slug, reply, fixed, fixes)) {
    console.log(`[review] replied to the review of ${slug}`);
  } else {
    console.error(`[review] the review of ${slug} is not waiting for a reply (there is none, it has one, or it changed while this was being written). Nothing changed.`);
    ok = false;
  }
}
await pool.end();
process.exit(ok ? 0 : 1);
