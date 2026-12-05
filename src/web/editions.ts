import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { db } from "../db/client.js";
import { editionRows } from "../db/schema.js";
import { plainOf } from "./editionText.js";

// An edition of the report: where AI was focused over one window, drawn from
// every video the followed channels published in it. It is written once, by
// an AI model from the window's data, in its own voice and openly so, and
// from then on it does not change, whatever later happens to the analyses it
// was drawn from. The editor argues with it in notes; he does not rewrite it.
//
// Editions are kept in two places. Issue 01 is a JSON file in content/editions,
// kept in the repository, and counts as published. Every later one is written
// by the job (src/worker/edition-write.ts) and kept in the database (the
// `editions` table), so it shows on the site with nothing to deploy: first as
// a draft that only an administrator can open, then, once published from
// /admin/drafts, numbered and public (editionDrafts.ts).
//
// In prose, a link is written [words](v:PUBLICID#item-ITEMID) for the row of a video's
// analysis page that the words rest on (the page opens on that row and lights it), or
// [words](v:PUBLICID) for the page alone, or [words](https://...) for anywhere else;
// **words** are set bold.

const Voice = z.object({
  claim: z.string(), // the point, in the analysis's words (not a quotation)
  channel: z.string(),
  publicId: z.string(), // the video's page here
  youtubeId: z.string(),
  seconds: z.number(), // where in the video it is said
});
const Thing = z.object({
  name: z.string(),
  kind: z.enum(["tool", "model", "company", "term"]),
  channels: z.number(), // how many of the followed channels raised it in the window
  link: z.string().nullable().optional(),
});
const Thread = z.object({
  id: z.string(), // for the address: /report/…#id
  title: z.string(),
  standfirst: z.string(),
  channels: z.number(), // how many channels' videos are behind this thread
  videos: z.array(z.string()), // their public ids
  body: z.array(z.string()), // paragraphs
  things: z.array(Thing),
  voices: z.array(Voice),
});
// A tool worth trying: not the ones everyone already knows.
// `seconds`: where in its video the tool comes up (shown as a timestamp when given).
// `item`: the id of the analysis row it was drawn from, which the report's heart puts on a reader's
// profile (editionHearts.ts). Absent on Issue 01 and on any issue written before it was recorded;
// the row is then found by its video and moment.
const Pick = z.object({ name: z.string(), what: z.string(), link: z.string().nullable(), channel: z.string(), publicId: z.string(), seconds: z.number().nullable().optional(), item: z.string().nullable().optional() });
// A piece of advice from a video, with the moment it is given.
// `link`: where the tip's heading points (the page falls back to a web search for it).
// `item`: the analysis row it was drawn from, as for a tool.
const Tip = z.object({ tip: z.string(), why: z.string(), link: z.string().nullable().optional(), channel: z.string(), publicId: z.string(), youtubeId: z.string(), seconds: z.number(), item: z.string().nullable().optional() });
// An editor's note: a phrase of the edition the editor took issue with, and
// the exchange with the model that wrote it that followed. Notes are kept in
// the database (editionNotes.ts); a few settled early on are in a file beside
// the edition (<slug>.notes.json). Either way the draft is never touched: the
// reader gets the report as the model wrote it, and the argument about it on top.
//   where: which paragraph. One of: lede, thread:<id>:standfirst,
//     thread:<id>:body:<n>, thread:<id>:voice:<n> (a line under "What was
//     said"), tool:<n>, tip:<n> (and tool:<n>:name, tip:<n>:name for the title), opinion:<n>, radar:<n>, method:<n>;
//     and the headings thread:<id>:title, opinion:title, radar:<n>:title
//     (n counts from 0).
//   quote: the phrase, exactly as it reads on the page, once in that paragraph.
const Note = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  where: z.string(),
  quote: z.string().min(2),
  // at: when it was said. fixes: the typos put right in an editor's turn, each as "was -> now".
  // model, costUsd: the model that wrote one of its turns, and what that cost (shown to the editor alone).
  turns: z.array(z.object({ who: z.enum(["editor", "ai"]), text: z.string().min(1), at: z.string().optional(), fixes: z.array(z.string()).optional(), model: z.string().optional(), costUsd: z.number().optional() })).min(1),
});
// `live`: kept in the database (editionNotes.ts) and still open to change, not frozen in the file.
// `state`: how the model's answer stands while the editor spoke last (src/edition/replies.ts).
export type EditionNote = z.infer<typeof Note> & { live?: boolean; state?: "writing" | "failed" | "limit" | "stuck" | null };
const Notes = z.object({ notes: z.array(Note) });
const CorpusVideo = z.object({ publicId: z.string(), youtubeId: z.string(), title: z.string(), channel: z.string(), publishedAt: z.string(), durationSeconds: z.number().nullable() });
export const Edition = z.object({
  slug: z.string(),
  number: z.number(),
  status: z.enum(["draft", "published"]),
  headline: z.string(),
  // Who made it, in a line under the headline. The report is written by an AI and says so.
  byline: z.string().nullable().default(null),
  lede: z.string(),
  window: z.object({ from: z.string(), to: z.string() }),
  threads: z.array(Thread),
  tools: z.array(Pick).default([]),
  tips: z.array(Tip).default([]),
  // The one place the edition speaks for itself: a short opinion, marked as one.
  opinion: z.object({ title: z.string(), body: z.array(z.string()) }).nullable().default(null),
  radar: z.array(z.object({ title: z.string(), note: z.string(), publicId: z.string().nullable() })),
  corpus: z.array(CorpusVideo),
  channels: z.array(z.object({ name: z.string(), beat: z.string(), videos: z.number() })),
  missing: z.array(z.object({ title: z.string(), channel: z.string(), why: z.string() })),
  method: z.array(z.string()),
});
export type EditionData = z.infer<typeof Edition>;
export type Edition = EditionData & { notes: EditionNote[] };

// The words of one paragraph of an edition, by its `where`; null when there is no such paragraph.
export function blockText(e: z.infer<typeof Edition>, where: string): string | null {
  const [kind, a, b, c] = where.split(":");
  const at = (list: string[] | undefined, n: string | undefined) => (list && n != null && /^\d+$/.test(n) ? (list[Number(n)] ?? null) : null);
  if (kind === "lede") return e.lede;
  if (kind === "thread") {
    const t = e.threads.find((x) => x.id === a);
    if (!t) return null;
    return b === "title" ? t.title : b === "standfirst" ? t.standfirst : b === "body" ? at(t.body, c) : b === "voice" ? at(t.voices.map((v) => v.claim), c) : null;
  }
  // tool:<n> and tip:<n> are the description; tool:<n>:name and tip:<n>:name the title, for a note on the whole entry.
  if (kind === "tool") return b === "name" ? at(e.tools.map((x) => x.name), a) : b == null ? at(e.tools.map((x) => x.what), a) : null;
  if (kind === "tip") return b === "name" ? at(e.tips.map((x) => x.tip), a) : b == null ? at(e.tips.map((x) => x.why), a) : null;
  // A heading can be noted too: thread:<id>:title, opinion:title, radar:<n>:title.
  if (kind === "opinion") return a === "title" ? (e.opinion?.title ?? null) : at(e.opinion?.body, a);
  if (kind === "radar") return b === "title" ? at(e.radar.map((x) => x.title), a) : b == null ? at(e.radar.map((x) => x.note), a) : null;
  if (kind === "method") return at(e.method, a);
  return null;
}
export type EditionThread = z.infer<typeof Thread>;

// An edition's notes, from <slug>.notes.json if there is one. A note whose phrase is not in the
// paragraph it names (the wording moved, a typo) is left off the page and said in the log, so a
// broken note can never show.
function notesFor(dir: string, slug: string, e: z.infer<typeof Edition>): EditionNote[] {
  let raw: string;
  try {
    raw = readFileSync(join(dir, `${slug}.notes.json`), "utf8");
  } catch {
    return [];
  }
  const read = Notes.safeParse(JSON.parse(raw));
  if (!read.success) {
    console.error(`[editions] ${slug}.notes.json is not valid: ${read.error.message.slice(0, 300)}`);
    return [];
  }
  return read.data.notes.filter((n) => {
    const text = blockText(e, n.where);
    const ok = text != null && plainOf(text).includes(n.quote);
    if (!ok) console.error(`[editions] ${slug}: note "${n.id}" does not match its paragraph (${n.where}); left off the page`);
    return ok;
  });
}

let kept: Edition[] | null = null;
// The editions kept as files. Read once: a file does not change while the site runs. Each counts
// as published, whatever its file says: Issue 01 was published before drafts existed.
export function fileEditions(): Edition[] {
  if (kept) return kept;
  const dir = join(process.cwd(), "content", "editions");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    files = [];
  }
  kept = files
    .filter((f) => !f.endsWith(".notes.json"))
    .flatMap((f) => {
      const read = Edition.safeParse(JSON.parse(readFileSync(join(dir, f), "utf8")));
      if (!read.success) console.error(`[editions] ${f} is not a valid edition: ${read.error.message.slice(0, 300)}`);
      return read.success ? [{ ...read.data, status: "published" as const, notes: notesFor(dir, f.replace(/\.json$/, ""), read.data) }] : [];
    });
  return kept;
}

// The editions kept in the database, as they stand now: a draft has number 0 until it is published.
async function storedEditions(): Promise<Edition[]> {
  const rows = await db.select().from(editionRows);
  return rows.flatMap((r) => {
    const read = Edition.safeParse({ ...r.content, slug: r.slug, status: r.status, number: r.number ?? 0 });
    if (!read.success) console.error(`[editions] ${r.slug} in the database is not a valid edition: ${read.error.message.slice(0, 300)}`);
    return read.success ? [{ ...read.data, notes: [] }] : [];
  });
}

// The newest window first; of two with the same window, the higher number (a draft last).
export const newestFirst = (a: Pick<Edition, "number" | "window">, b: Pick<Edition, "number" | "window">): number => b.window.to.localeCompare(a.window.to) || b.number - a.number;

// Every edition, drafts included, the newest first. Who may see a draft is the caller's to decide.
export async function editions(): Promise<Edition[]> {
  return [...fileEditions(), ...(await storedEditions())].sort(newestFirst);
}
export const editionBySlug = async (slug: string): Promise<Edition | null> => (await editions()).find((e) => e.slug === slug) ?? null;
// The edition /report and the home page open: the published one with the latest window. Never a draft.
export const latestPublished = async (): Promise<Edition | null> => (await editions()).find((e) => e.status === "published") ?? null;
// The published issues either side of one, for the line under its nameplate: the one before (an
// earlier last day covered) and the one after, in the order the menu uses to find the latest (the last
// day covered, then the number). A draft is never in the sequence, and has no neighbours of its own.
export type Neighbour = { slug: string; number: number; window: { from: string; to: string } };
export function neighbours(all: Pick<Edition, "slug" | "number" | "status" | "window">[], slug: string): { previous: Neighbour | null; next: Neighbour | null } {
  const issues = all.filter((e) => e.status === "published").sort(newestFirst);
  const at = issues.findIndex((e) => e.slug === slug);
  const pick = (e: Neighbour | undefined): Neighbour | null => (e ? { slug: e.slug, number: e.number, window: e.window } : null);
  if (at < 0) return { previous: null, next: null };
  return { previous: pick(issues[at + 1]), next: pick(issues[at - 1]) };
}
// Whether a viewer may open an edition: a draft is for an administrator alone; to anyone else it does not exist.
export const visibleTo = (e: Edition, admin: boolean): boolean => e.status === "published" || admin;
