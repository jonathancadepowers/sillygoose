import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { editionNotes, type NoteTurn } from "../db/schema.js";
import { blockText, type Edition, type EditionNote } from "./editions.js";
import { plainOf } from "./editionText.js";

// An edition's notes come from two places. The file beside the edition
// (<slug>.notes.json) holds the ones that are settled. The database holds the
// ones being argued out now: the editor writes on the report page, the model
// that wrote the edition answers from a Claude Code session, and the page
// shows each turn as it lands, with nothing to deploy. A note in the database
// takes the place of one in the file with the same id.

// Where a phrase sits in its paragraph, or null when it is not there.
const spanOf = (e: Edition, where: string, quote: string): { from: number; to: number } | null => {
  const text = blockText(e, where);
  const from = text == null ? -1 : plainOf(text).indexOf(quote);
  return from < 0 ? null : { from, to: from + quote.length };
};

// Every note on an edition, as the page shows them. One whose phrase is no longer in its paragraph is left off.
export async function notesOf(e: Edition): Promise<EditionNote[]> {
  const rows = await db.select().from(editionNotes).where(eq(editionNotes.edition, e.slug)).orderBy(editionNotes.createdAt);
  const filed = new Set(e.notes.map((n) => n.id));
  // `live` (may still be removed) only for a note that is in the database alone.
  const live: EditionNote[] = rows.filter((r) => r.turns.length > 0 && spanOf(e, r.place, r.quote)).map((r) => ({ id: r.key, where: r.place, quote: r.quote, turns: r.turns, live: !filed.has(r.key) }));
  const taken = new Set(rows.map((r) => r.key));
  return [...e.notes.filter((n) => !taken.has(n.id)), ...live];
}

// A note is waiting when the editor spoke last.
export const waiting = (n: EditionNote): boolean => n.turns.at(-1)?.who === "editor";

const keyFrom = (quote: string): string =>
  quote
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join("-")
    .slice(0, 36)
    .replace(/-+$/, "") || "note";

const turn = (who: NoteTurn["who"], text: string): NoteTurn => ({ who, text, at: new Date().toISOString() });

// A new note from the editor. Refused (with the reason) when the phrase is not in that paragraph once, or runs into a phrase already noted.
export async function addNote(e: Edition, where: string, quote: string, text: string): Promise<{ id: string } | { error: string }> {
  const words = blockText(e, where);
  if (words == null) return { error: "There is no such paragraph in this edition." };
  const plain = plainOf(words);
  const at = spanOf(e, where, quote);
  if (!at) return { error: "Those words are not in that paragraph as it reads. Select them again, within one paragraph." };
  if (plain.indexOf(quote, at.from + 1) >= 0) return { error: "Those words come more than once in that paragraph. Select a few more, so it is clear which." };
  const all = await notesOf(e);
  for (const n of all.filter((x) => x.where === where)) {
    const their = spanOf(e, n.where, n.quote);
    if (their && at.from < their.to && at.to > their.from) return { error: "That runs into a phrase that already has a note. Add to that note instead." };
  }
  const taken = new Set(all.map((n) => n.id));
  const base = keyFrom(quote);
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`;
  const made = await db.insert(editionNotes).values({ edition: e.slug, key, place: where, quote, turns: [turn("editor", text)] }).onConflictDoNothing().returning({ key: editionNotes.key });
  return made[0] ? { id: made[0].key } : { error: "That did not save. Try once more." };
}

// One more turn on a note. A note that so far lives only in the file is first copied into the database, whole.
export async function addTurn(e: Edition, id: string, who: NoteTurn["who"], text: string): Promise<boolean> {
  const from = e.notes.find((n) => n.id === id);
  if (from) await db.insert(editionNotes).values({ edition: e.slug, key: id, place: from.where, quote: from.quote, turns: from.turns }).onConflictDoNothing();
  const done = await db
    .update(editionNotes)
    .set({ turns: sql`${editionNotes.turns} || ${JSON.stringify([turn(who, text)])}::jsonb`, updatedAt: new Date() })
    .where(and(eq(editionNotes.edition, e.slug), eq(editionNotes.key, id)))
    .returning({ key: editionNotes.key });
  return done.length > 0;
}

// The model's answer to a waiting note. `fixed`, when given, is the editor's last turn with its
// typos put right, and `fixes` says what each was. False when the note is not waiting for one.
export async function answer(e: Edition, id: string, reply: string, fixed?: string, fixes?: string[]): Promise<boolean> {
  const [row] = await db.select().from(editionNotes).where(and(eq(editionNotes.edition, e.slug), eq(editionNotes.key, id)));
  const last = row?.turns.at(-1);
  if (!row || last?.who !== "editor") return false;
  const turns: NoteTurn[] = [...row.turns.slice(0, -1), fixed && fixes?.length ? { ...last, text: fixed, fixes } : last, turn("ai", reply)];
  // Only if nothing was said in the meantime: otherwise the answer would be to the wrong words.
  const done = await db
    .update(editionNotes)
    .set({ turns, updatedAt: new Date() })
    .where(and(eq(editionNotes.id, row.id), sql`jsonb_array_length(${editionNotes.turns}) = ${row.turns.length}`))
    .returning({ key: editionNotes.key });
  return done.length > 0;
}

// Takes a note that is in the database off the page. One that is frozen in the file stays.
export async function removeNote(e: Edition, id: string): Promise<boolean> {
  if (e.notes.some((n) => n.id === id)) return false;
  const gone = await db.delete(editionNotes).where(and(eq(editionNotes.edition, e.slug), eq(editionNotes.key, id))).returning({ key: editionNotes.key });
  return gone.length > 0;
}
