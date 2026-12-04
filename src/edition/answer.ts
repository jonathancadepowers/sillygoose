// What the model is given to answer the editor's note on an issue of the report, or his review of
// it, and how much of it fits the price of one reply. Nothing here calls the model or the database:
// replies.ts does, with these.
//
// A note's answer is given the whole issue, the paragraph and phrase, the thread so far, and then
// the source data nearest the passage, in this order, as much as the price allows: the analysis rows
// the passage itself cites (the rows its links point to; the row behind a tool, tip or "What was
// said" line), then the other rows of those same videos, then the title, channel and summary of the
// topic's other videos. The issue, the thread and the rules are never cut. The review's reply is
// given the whole issue, his answers, and every note on the issue with its exchange.
import type { NoteTurn, ReviewAnswer } from "../db/schema.js";
import type { EditionData, EditionNote } from "../web/editions.js";
import { blockText } from "../web/editions.js";
import { plainOf } from "../web/editionText.js";
import type { WindowItem, WindowVideo } from "./gather.js";

// A Claude model's proper name from its API name: claude-fable-5-2 is "Claude Fable 5.2".
export function modelName(id: string): string {
  const m = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/);
  if (!m) return id;
  return `Claude ${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

// What one reply cost, as he is shown it beside the model: "$0.19", or "under $0.01".
export const costLine = (usd: number): string => (usd < 0.005 ? "under $0.01" : `$${usd.toFixed(2)}`);
// The day's limit as the page names it: "$10", or "$7.50".
export const dollars = (usd: number): string => (Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`);

// ---- The issue, as the model reads it ----

// A link in the issue's prose, shortened for the model: a video's page, or a row of it, by the
// video's id alone ([words](v:ab12cd34)). Which rows the passage's own links point to is said with
// its source data.
const shortLinks = (text: string): string => text.replace(/\]\(v:([a-z0-9]+)#item-[^)]+\)/g, "](v:$1)");

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// The whole issue as plain text, each paragraph marked with its place ([lede], [thread:fable:body:2]...)
// so that a note's passage can be found in it.
export function issueText(e: EditionData): string {
  const out: string[] = [];
  out.push(`${e.status === "draft" ? "Draft" : `Issue ${String(e.number).padStart(2, "0")}`}: ${e.headline}`);
  if (e.byline) out.push(e.byline);
  out.push(`Window: ${e.window.from} to ${e.window.to}. ${e.corpus.length} videos from ${e.channels.filter((c) => c.videos > 0).length} channels.`);
  out.push("", `[lede] ${shortLinks(e.lede)}`);
  for (const t of e.threads) {
    out.push("", `TOPIC [thread:${t.id}:title] ${t.title} (${t.channels} channels; videos ${t.videos.join(", ")})`);
    out.push(`[thread:${t.id}:standfirst] ${shortLinks(t.standfirst)}`);
    t.body.forEach((b, i) => out.push(`[thread:${t.id}:body:${i}] ${shortLinks(b)}`));
    if (t.things.length) out.push(`Tools and terms: ${t.things.map((x) => x.name).join(", ")}`);
    out.push("What was said:");
    t.voices.forEach((v, i) => out.push(`[thread:${t.id}:voice:${i}] ${shortLinks(v.claim)} (${v.channel}, video ${v.publicId} at ${mmss(v.seconds)})`));
  }
  if (e.tools.length) {
    out.push("", "TOOLS WORTH TRYING");
    e.tools.forEach((t, i) => out.push(`[tool:${i}:name] ${t.name}`, `[tool:${i}] ${shortLinks(t.what)} (${t.channel}, video ${t.publicId}${t.seconds != null ? ` at ${mmss(t.seconds)}` : ""})`));
  }
  if (e.tips.length) {
    out.push("", "TIPS");
    e.tips.forEach((t, i) => out.push(`[tip:${i}:name] ${t.tip}`, `[tip:${i}] ${shortLinks(t.why)} (${t.channel}, video ${t.publicId} at ${mmss(t.seconds)})`));
  }
  if (e.opinion) {
    out.push("", `HOT TAKE [opinion:title] ${e.opinion.title}`);
    e.opinion.body.forEach((b, i) => out.push(`[opinion:${i}] ${shortLinks(b)}`));
  }
  if (e.radar.length) {
    out.push("", "ON THE RADAR");
    e.radar.forEach((r, i) => out.push(`[radar:${i}:title] ${r.title}`, `[radar:${i}] ${shortLinks(r.note)}${r.publicId ? ` (video ${r.publicId})` : ""}`));
  }
  out.push("", "HOW THIS WAS MADE");
  e.method.forEach((m, i) => out.push(`[method:${i}] ${shortLinks(m)}`));
  if (e.missing.length) out.push("", `Could not be included: ${e.missing.map((m) => `${m.title} (${m.channel}: ${m.why})`).join("; ")}`);
  return out.join("\n");
}

// ---- The source data nearest a passage ----

// What the passage rests on: the rows it cites, and the videos it names.
export type Cited = { rows: { publicId: string; itemId?: string; seconds?: number; name?: string; section?: string }[]; videos: string[]; topic: string[] };

export function citedBy(e: EditionData, where: string): Cited {
  const rows: Cited["rows"] = [];
  const videos: string[] = [];
  const add = (v: string) => {
    if (!videos.includes(v)) videos.push(v);
  };
  for (const m of (blockText(e, where) ?? "").matchAll(/\]\(v:([a-z0-9]+)(?:#item-([^)]+))?\)/g)) {
    add(m[1]!);
    if (m[2]) rows.push({ publicId: m[1]!, itemId: m[2] });
  }
  const [kind, a, b, c] = where.split(":");
  const n = (s: string | undefined) => (s != null && /^\d+$/.test(s) ? Number(s) : -1);
  if (kind === "tool") {
    const t = e.tools[n(a)];
    if (t) {
      rows.unshift({ publicId: t.publicId, seconds: t.seconds ?? undefined, name: plainOf(t.name), section: "tool" });
      add(t.publicId);
    }
  } else if (kind === "tip") {
    const t = e.tips[n(a)];
    if (t) {
      rows.unshift({ publicId: t.publicId, seconds: t.seconds });
      add(t.publicId);
    }
  } else if (kind === "thread" && b === "voice") {
    const v = e.threads.find((x) => x.id === a)?.voices[n(c)];
    if (v) {
      rows.unshift({ publicId: v.publicId, seconds: v.seconds, name: plainOf(v.claim) });
      add(v.publicId);
    }
  } else if (kind === "radar") {
    const r = e.radar[n(a)];
    if (r?.publicId) add(r.publicId);
  }
  // The topic: the thread the passage is in, or else every thread that draws on a video it names.
  const thread = kind === "thread" ? e.threads.find((x) => x.id === a) : undefined;
  const topic = thread ? thread.videos : [...new Set(e.threads.filter((t) => t.videos.some((v) => videos.includes(v))).flatMap((t) => t.videos))];
  return { rows, videos: [...new Set([...rows.map((r) => r.publicId), ...videos])], topic: topic.filter((v) => !videos.includes(v) && !rows.some((r) => r.publicId === v)) };
}

const words = (s: string): Set<string> => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
// The row a tool, tip or "What was said" line rests on: the one at its moment, the closest in name when several are.
function rowAt(v: WindowVideo, r: Cited["rows"][number]): WindowItem | null {
  if (r.itemId) return v.items.find((i) => i.id === r.itemId) ?? null;
  const want = words(r.name ?? "");
  const score = (i: WindowItem) => [...words(`${i.name} ${i.what}`)].filter((w) => want.has(w)).length;
  const kin = v.items.filter((i) => !r.section || i.section === r.section);
  // With no moment given (a tool can lack one), the row of its kind closest in name.
  const at = r.seconds == null ? kin.filter((i) => score(i) > 0) : kin.filter((i) => i.seconds === Math.round(r.seconds!));
  if (!at.length) return null;
  return [...at].sort((x, y) => score(y) - score(x))[0]!;
}

const rowLine = (v: WindowVideo, i: WindowItem): string =>
  JSON.stringify({
    video: v.publicId,
    section: i.section,
    name: i.name,
    what: i.what,
    ...(i.context ? { context: i.context } : {}),
    at: mmss(i.seconds),
    ...(i.role ? { role: i.role } : {}),
    ...(i.link ? { link: i.link } : {}),
  });
const videoLine = (v: WindowVideo): string => JSON.stringify({ video: v.publicId, title: v.title, channel: v.channel, ...(v.summary ? { summary: v.summary } : {}) });

// One piece of source data: a line, under the heading of its kind. Added in order until the price is reached.
export type Chunk = { kind: 1 | 2 | 3; text: string };
const HEADINGS: Record<Chunk["kind"], string> = {
  1: "THE ROWS THE PASSAGE CITES (the analysis rows its links point to, or the row behind it)",
  2: "THE OTHER ROWS OF THOSE VIDEOS (each video's title, channel and summary first)",
  3: "THE TOPIC'S OTHER VIDEOS (title, channel and summary only)",
};

export function sourceChunks(e: EditionData, where: string, found: WindowVideo[]): Chunk[] {
  const byId = new Map(found.map((v) => [v.publicId, v]));
  const cited = citedBy(e, where);
  const out: Chunk[] = [];
  const used = new Set<string>();
  const shown = new Set<string>();
  for (const r of cited.rows) {
    const v = byId.get(r.publicId);
    const i = v ? rowAt(v, r) : null;
    if (!v || !i || used.has(i.id)) continue;
    used.add(i.id);
    out.push({ kind: 1, text: `${JSON.stringify({ video: v.publicId, title: v.title, channel: v.channel })}\n${rowLine(v, i)}` });
  }
  for (const id of cited.videos) {
    const v = byId.get(id);
    if (!v) continue;
    v.items
      .filter((i) => !used.has(i.id))
      .forEach((i, n) => {
        const head = n === 0 && !shown.has(v.publicId) ? `${videoLine(v)}\n` : "";
        shown.add(v.publicId);
        out.push({ kind: 2, text: `${head}${rowLine(v, i)}` });
      });
    if (!shown.has(v.publicId)) {
      shown.add(v.publicId);
      out.push({ kind: 2, text: videoLine(v) });
    }
  }
  for (const id of cited.topic) {
    const v = byId.get(id);
    if (v) out.push({ kind: 3, text: videoLine(v) });
  }
  return out;
}

export function sourceText(chunks: Chunk[]): string {
  if (!chunks.length) return "(None of the videos it rests on could be found.)";
  const out: string[] = [];
  let kind = 0;
  for (const c of chunks) {
    if (c.kind !== kind) out.push(`${out.length ? "\n" : ""}${HEADINGS[c.kind]}`);
    kind = c.kind;
    out.push(c.text);
  }
  return out.join("\n");
}

// ---- What the model is told ----

const VOICE = `The issue was written by you, from the breakdowns another model (Google's Gemini) made of every video the followed channels published in the window: rows, each a tool, term, tip or point raised at a moment of a video. A row's words are the breakdown's, not the speaker's.`;

const HOW = `## How to answer

- Answer as the author, in the issue's own voice: first person, plain, short. Two to four sentences is usual. The answer goes on the page, so it must read on its own there.
- Be honest. If he is right, say so and say what you should have written. If you think he is wrong, say why. Do not flatter, do not grovel, do not defend a weak line.
- Do not claim feelings, stakes or experiences you do not have. If the line he objects to did that, concede it.
- Stay on the phrase. Do not bring in material that is not in the issue's data. When he disputes a factual claim, say what the rows the passage cites record, and whether the issue reported them fairly.
- He may reply, and you answer again. The exchange goes on until he moves to another phrase or says it is done.
- You do not change the issue. The draft stays as written. That is the point.

A line under "What was said" is someone else's point as the analysis recorded it, not the issue's own claim and not a quotation. When he takes issue with one, say what the creator argued (from the row behind it: the video and the moment), say plainly whether the line is a fair record of it, and only then give your own view. Do not defend a creator's point as if it were yours.

## The editor's typos

His words are recorded as he wrote them, with obvious typos fixed and nothing else: never his meaning, his word choice or his punctuation style. He asked for this, and to be shown every fix.`;

const NOTE_ANSWER = `## Your answer

Answer with one JSON object:
- "reply": your answer, as it will read on the page. Plain text, no markup.
- "turns": one entry for each of his turns since your last answer (the ones marked UNANSWERED), in order: "text", the turn whole with obvious typos put right (given back exactly as it was when there are none), and "fixes", one entry for each change, written "makes we want" to "makes me want" (empty when there is nothing to fix).`;

export const NOTE_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    turns: { type: "array", items: { type: "object", properties: { text: { type: "string" }, fixes: { type: "array", items: { type: "string" } } }, required: ["text", "fixes"], additionalProperties: false } },
  },
  required: ["reply", "turns"],
  additionalProperties: false,
} as const;

export function noteSystem(model: string, e: EditionData): string {
  return `You are ${modelName(model)}. You wrote this issue of Silly Goose Field Notes, the fortnightly report at sillygoose.tv on where the attention of the AI channels the site follows went over a window of days. ${VOICE}

The editor, Jonathan, is the person who had the idea, built the site and chose the channels. He does not rewrite the issue. He argues with it, in public: he picks a phrase, says what is wrong with it, and you answer as its author. The whole exchange is published on the page as a note on that phrase, under the names "Jonathan" and "AI". Readers see the issue unchanged, with the argument one click away.

${HOW}

${NOTE_ANSWER}

## The issue, whole

Each paragraph is marked with its place. A link is written [words](v:VIDEO), VIDEO being a video's id.

${issueText(e)}`;
}

// The turns since the model last answered: the ones the answer is to.
export const unanswered = (turns: NoteTurn[]): number => {
  let n = 0;
  for (let i = turns.length - 1; i >= 0 && turns[i]!.who === "editor"; i--) n++;
  return n;
};

export function noteMessage(e: EditionData, note: Pick<EditionNote, "where" | "quote" | "turns">, sources: string): string {
  const open = turns(note.turns);
  return `His note is on the phrase "${note.quote}", in the paragraph [${note.where}]:

${plainOf(blockText(e, note.where) ?? "")}

The exchange so far:

${open}

## The source data nearest the passage

${sources}`;
}
const turns = (all: NoteTurn[]): string => {
  const from = all.length - unanswered(all);
  return all.map((t, i) => `${t.who === "editor" ? (i >= from ? "Jonathan (UNANSWERED)" : "Jonathan") : "You"}: ${t.text}`).join("\n\n");
};

// What the model answered, read: the reply, and his unanswered turns with any typos put right
// (null for a turn left as it was). Null when it is not an answer.
export function readNoteAnswer(text: string, open: number): { reply: string; turns: ({ text: string; fixes: string[] } | null)[] } | null {
  const got = parse(text) as { reply?: unknown; turns?: unknown } | null;
  const reply = typeof got?.reply === "string" ? got.reply.trim() : "";
  if (!reply) return null;
  const given = Array.isArray(got!.turns) && got!.turns.length === open ? (got!.turns as { text?: unknown; fixes?: unknown }[]) : [];
  const turns = Array.from({ length: open }, (_, i) => {
    const t = given[i];
    const fixes = Array.isArray(t?.fixes) ? t.fixes.filter((f): f is string => typeof f === "string" && f.trim().length > 0) : [];
    return typeof t?.text === "string" && t.text.trim() && fixes.length ? { text: t.text.trim(), fixes } : null;
  });
  return { reply, turns };
}
const parse = (text: string): unknown => {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return null;
  }
};

// ---- The review ----

export const REVIEW_SCHEMA = {
  type: "object",
  properties: { reply: { type: "string" }, fixed: { type: "array", items: { type: "string" } }, fixes: { type: "array", items: { type: "string" } } },
  required: ["reply", "fixed", "fixes"],
  additionalProperties: false,
} as const;

export function reviewSystem(model: string, e: EditionData): string {
  return `You are ${modelName(model)}. You wrote this issue of Silly Goose Field Notes, the fortnightly report at sillygoose.tv on where the attention of the AI channels the site follows went over a window of days. ${VOICE}

The editor, Jonathan, is the person who had the idea, built the site and chose the channels. He does not rewrite the issue. He argues with it in public notes on its phrases, and after reading it he answers four set questions about it at the foot of the page: two marks out of five, with no words (how good the issue was, and how much of it he could put to use this week), then, in words, what was most useful and what the next issue should do differently. His answers and your reply are shown to every reader.

## How to reply

- The reply answers the whole of what he said about the issue: the four answers and every discussion in the notes on the page. Go through the notes first and name the patterns in them (what he had to ask the meaning of, what he pushed back on, what he said he wants more or less of), then say what the next issue will do about each, concretely. Do not reply to the survey alone.
- Write as the issue's author: first person, plain, honest. Do not flatter, do not grovel, do not claim feelings, stakes or experiences you do not have.
- What you promise here is given to the writer of the next issue as a standing instruction, so promise only what can be done.
- Paragraphs parted by a blank line, no other markup.

## The editor's typos

His words are recorded as he wrote them, with obvious typos fixed and nothing else: never his meaning, his word choice or his punctuation style. He asked for this, and to be shown every fix.

## Your answer

Answer with one JSON object:
- "reply": your reply, as it will read on the page.
- "fixed": one entry for every one of his four answers, in order: its words with obvious typos put right, or exactly as they were (an empty string for an answer given as a mark alone).
- "fixes": one entry for each change, written "makes we want" to "makes me want". Empty when there is nothing to fix.

## The issue, whole

Each paragraph is marked with its place. A link is written [words](v:VIDEO), VIDEO being a video's id.

${issueText(e)}`;
}

export function reviewMessage(answers: ReviewAnswer[], notes: Pick<EditionNote, "where" | "quote" | "turns">[]): string {
  const said = answers.map((a, i) => `${i + 1}. ${a.q}\n${a.rating != null ? `${a.rating} out of 5` : a.text || "(no answer)"}`).join("\n\n");
  const argued = notes.length
    ? notes.map((n, i) => `Note ${i + 1}, on "${n.quote}" [${n.where}]:\n${n.turns.map((t) => `${t.who === "editor" ? "Jonathan" : "You"}: ${t.text}`).join("\n")}`).join("\n\n")
    : "(He wrote no notes on this issue.)";
  return `His answers:

${said}

Every note on the issue, with its exchange:

${argued}`;
}

export function readReviewAnswer(text: string, answers: ReviewAnswer[]): { reply: string; fixed: string[] | null; fixes: string[] } | null {
  const got = parse(text) as { reply?: unknown; fixed?: unknown; fixes?: unknown } | null;
  const reply = typeof got?.reply === "string" ? got.reply.trim() : "";
  if (!reply) return null;
  const fixes = Array.isArray(got!.fixes) ? got!.fixes.filter((f): f is string => typeof f === "string" && f.trim().length > 0) : [];
  const ok = Array.isArray(got!.fixed) && got!.fixed.length === answers.length && got!.fixed.every((f, i) => typeof f === "string" && (answers[i]!.rating != null || !answers[i]!.text || f.trim().length > 0));
  const fixed = ok ? (got!.fixed as string[]).map((f, i) => (answers[i]!.rating != null ? answers[i]!.text : f.trim())) : null;
  return { reply, fixed: fixes.length ? fixed : null, fixes: fixed ? fixes : [] };
}

// ---- The price ----

// USD per million tokens.
export type Price = { input: number; output: number };
// The most a reply may write (its thinking included), and the least room it must be left: source
// data is added only while at least that much is left. Below `least`, no answer is attempted.
export const ROOM = { note: { most: 6000, floor: 3000, least: 1200 }, review: { most: 8000, floor: 3000, least: 1500 } } as const;

// The most the answer may write once the prompt takes `inputTokens`, within `capUsd`.
export const roomFor = (inputTokens: number, price: Price, capUsd: number, most: number): number => Math.min(most, Math.floor(((capUsd - (inputTokens * price.input) / 1e6) * 1e6) / price.output));

// How many of the chunks fit: added in order while the prompt, at `estimate` tokens a chunk, leaves the
// answer at least `floor` tokens of room within the cap. Stops at the first that does not fit.
export function howMany(fixedTokens: number, estimates: number[], price: Price, capUsd: number, floor: number): number {
  let tokens = fixedTokens;
  let n = 0;
  for (const t of estimates) {
    if (roomFor(tokens + t, price, capUsd, Infinity) < floor) break;
    tokens += t;
    n++;
  }
  return n;
}
// A chunk's tokens, guessed from its length before it is counted exactly: generously, at three characters a token.
export const guess = (text: string): number => Math.ceil(text.length / 3) + 2;
