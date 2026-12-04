// The model's side of an editor's note on the report (src/web/editionNotes.ts).
// Run from the Claude Code session that wrote the edition, so that the answer
// comes from the author and not from a model called cold over an API.
//   see what is waiting:   note-reply.ts <slug>
//   answer one:            note-reply.ts <slug> <note id> <base64 of JSON>
// The JSON is {"reply": "..."} and, when the editor's last turn had obvious
// typos, also {"fixed": "<that turn, put right>", "fixes": ["was -> now", ...]}.
// It is given in base64 so that no quote or dash in it can be mangled on the way.
//   locally:     npx tsx src/worker/note-reply.ts ...
//   production:  node dist/worker/note-reply.js ...
import { pool } from "../db/client.js";
import { blockText, editionBySlug } from "../web/editions.js";
import { answer, notesOf, waiting } from "../web/editionNotes.js";
import { plainOf } from "../web/editionText.js";

const [slug, id, packed] = process.argv.slice(2);
const edition = slug ? await editionBySlug(slug) : null;
let ok = true;
if (!edition) {
  console.error("Say which edition: its slug, like 2026-11-22.");
  ok = false;
} else if (!id) {
  const open = (await notesOf(edition)).filter(waiting);
  console.log(JSON.stringify({ waiting: open.map((n) => ({ id: n.id, where: n.where, quote: n.quote, paragraph: plainOf(blockText(edition, n.where) ?? ""), turns: n.turns.map((t) => ({ who: t.who, text: t.text })) })) }, null, 1));
} else {
  let said: { reply?: unknown; fixed?: unknown; fixes?: unknown } = {};
  try {
    said = JSON.parse(Buffer.from(packed ?? "", "base64").toString("utf8"));
  } catch {
    said = {};
  }
  const reply = typeof said.reply === "string" ? said.reply.trim() : "";
  const fixes = Array.isArray(said.fixes) ? said.fixes.filter((f): f is string => typeof f === "string") : [];
  if (!reply) {
    console.error("No reply was given.");
    ok = false;
  } else if (await answer(edition, id, reply, typeof said.fixed === "string" ? said.fixed : undefined, fixes)) {
    console.log(`[note] answered "${id}" on ${slug}`);
  } else {
    console.error(`[note] "${id}" on ${slug} is not waiting for an answer (or more was said while this one was being written). Nothing changed.`);
    ok = false;
  }
}
await pool.end();
process.exit(ok ? 0 : 1);
