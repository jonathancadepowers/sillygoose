// Checks an edition's editor's notes against the edition: every note must
// name a paragraph that exists and quote words that are in it, once.
//   npx tsx src/worker/edition-check.ts <slug>
// (See .claude/skills/annotate-edition for what a note is.)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blockText, editionBySlug } from "../web/editions.js";
import { plainOf } from "../web/editionText.js";

const slug = process.argv[2];
const edition = slug ? await editionBySlug(slug) : null;
if (!slug || !edition) {
  console.error("Say which edition: its slug, as in content/editions/<slug>.json.");
  process.exit(1);
}
let written: { id: string; where: string; quote: string; turns: unknown[] }[] = [];
try {
  written = JSON.parse(readFileSync(join(process.cwd(), "content", "editions", `${slug}.notes.json`), "utf8")).notes ?? [];
} catch {
  console.log(`[notes] ${slug}: no notes file`);
  process.exit(0);
}
let bad = 0;
const seen = new Set<string>();
for (const n of written) {
  const text = blockText(edition, n.where);
  const plain = text == null ? null : plainOf(text);
  const count = plain == null ? 0 : plain.split(n.quote).length - 1;
  const why = seen.has(n.id) ? "its id is used twice" : plain == null ? `there is no paragraph "${n.where}"` : count === 0 ? "its quote is not in that paragraph" : count > 1 ? "its quote appears more than once in that paragraph" : null;
  seen.add(n.id);
  if (why) bad++;
  console.log(`[notes] ${why ? "PROBLEM" : "ok     "} ${n.id} (${n.where}, ${n.turns?.length ?? 0} turns)${why ? `: ${why}` : ""}`);
}
console.log(`[notes] ${slug}: ${written.length} notes, ${bad} with problems`);
process.exit(bad ? 1 : 0);
