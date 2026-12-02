import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analyses, type Chapter } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { EXTRACTION_SYSTEM, secondsOfMarker } from "./prompts.js";

// A video's chapters: it divided into named parts, each running from its start
// to the next one's, as YouTube shows them under a video.
//
// Where the video's maker has written YouTube chapters (a list of times and
// titles in the description), those are the chapters, word for word. Only a
// video without them gets chapters of our own, written by the same model, from
// the same request, as the rest of its analysis. Both follow YouTube's rules:
// the first starts at 0:00, there are at least three, and each lasts at least
// ten seconds. A video under three minutes gets none of ours.

export const MIN_CHAPTERS = 3;
export const MIN_CHAPTER_SECONDS = 10;
// Shorter than this, a video without YouTube chapters is left without any.
export const OWN_CHAPTERS_FROM_SECONDS = 180;
const TITLE_MAX = 100;

// "0:00", "00:00", "1:02:05", optionally in brackets.
const TIME = String.raw`[\(\[]?((?:\d{1,2}:)?\d{1,2}:\d{2})[\)\]]?`;
// What sits between a time and its title: "0:00 - Intro", "0:00 | Intro", "(0:00) Intro".
const SEP = String.raw`(?:[-–—:|•·]\s*)?`;
const LEADING = new RegExp(String.raw`^\s*(?:[•·*>▶►-]\s*)?${TIME}\s*${SEP}(.*\S)\s*$`);
const TRAILING = new RegExp(String.raw`^\s*(.*?\S)\s*(?:[-–—:|•·]\s*)?${TIME}\s*$`);

const secondsOf = (time: string): number => {
  const parts = time.split(":").map(Number);
  return parts.reduce((s, n) => s * 60 + n, 0);
};

// One line of a description as a chapter, or null when it does not name one.
function chapterLine(line: string): Chapter | null {
  const lead = LEADING.exec(line);
  if (lead) return { seconds: secondsOf(lead[1]!), title: lead[2]!.trim() };
  const trail = TRAILING.exec(line);
  if (trail) return { seconds: secondsOf(trail[2]!), title: trail[1]!.replace(/\s*[-–—:|]$/, "").trim() };
  return null;
}

// True when a list would be shown by YouTube as chapters: it starts at 0:00,
// has at least three, each starts after the last, and each (the last one up
// to the video's end) lasts at least ten seconds.
export function validChapters(list: readonly Chapter[], duration: number): boolean {
  if (list.length < MIN_CHAPTERS || list[0]!.seconds !== 0) return false;
  for (let i = 0; i < list.length; i++) {
    const end = i + 1 < list.length ? list[i + 1]!.seconds : duration;
    if (!list[i]!.title || end - list[i]!.seconds < MIN_CHAPTER_SECONDS) return false;
  }
  return true;
}

// The chapters a maker wrote in a video's description, as YouTube reads them:
// the timed lines from the first one at 0:00 on, while their times go up.
// Null when there are none, or when they would not count as chapters on YouTube.
export function descriptionChapters(description: string | null | undefined, duration: number): Chapter[] | null {
  if (!description) return null;
  const lines = description.split(/\r?\n/);
  const start = lines.findIndex((l) => chapterLine(l)?.seconds === 0);
  if (start < 0) return null;
  const list: Chapter[] = [];
  for (const line of lines.slice(start)) {
    const c = chapterLine(line);
    if (!c) continue;
    if (list.length && c.seconds <= list[list.length - 1]!.seconds) break;
    list.push({ seconds: c.seconds, title: c.title.slice(0, TITLE_MAX) });
  }
  // The length we know can fall short of the real one (it is the end of the captions until the
  // video's details arrive), so chapters that start past it are dropped rather than the whole
  // list. One that starts inside the video is held to YouTube's rules like the rest.
  const within = list.filter((c) => c.seconds < duration);
  return validChapters(within, duration) ? within : null;
}

// The model's answer.
export const ChaptersPart = z.object({
  chapters: z
    .array(
      z.object({
        timestamp: z
          .string()
          .describe("Where the chapter begins: the [h:mm:ss] marker of the transcript line where its part of the video starts, copied exactly, without the brackets. The first chapter is 0:00:00."),
        title: z.string().describe("The chapter's title as a YouTube creator would write it: 2 to 7 words saying what that part of the video covers. No numbering, no time, no quotation marks."),
      }),
    )
    .describe("The video's chapters in order, together covering the whole video."),
});
export const chaptersPartJsonSchema = (() => {
  const j = z.toJSONSchema(ChaptersPart, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const ONLY_CHAPTERS = `For this request return only the chapters. Divide the whole video into chapters, as its maker would for YouTube: one for each part where the video moves on to something new (an introduction, each topic, demo or question in turn, a closing). The first starts at 0:00:00. Make roughly one chapter for every two to five minutes of video, at least ${MIN_CHAPTERS} and never more than 20, and none shorter than half a minute. Name each for what that part covers, in plain words, and never with what the video's sponsor is selling unless the part is the advert itself.`;

// The model's chapters made sound: readable times only, in order, the first
// moved to 0:00, any that start less than ten seconds after the one before (or
// before the end) dropped. Null unless at least three are left.
export function settleChapters(raw: { timestamp: string; title: string }[], duration: number): Chapter[] | null {
  const read = raw
    .map((c) => ({ seconds: secondsOfMarker(c.timestamp, duration), title: c.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) }))
    .filter((c): c is Chapter => c.seconds != null && c.title !== "")
    .sort((a, b) => a.seconds - b.seconds);
  if (!read.length) return null;
  read[0]!.seconds = 0;
  const list: Chapter[] = [];
  for (const c of read) {
    const last = list[list.length - 1];
    if (last && c.seconds - last.seconds < MIN_CHAPTER_SECONDS) continue;
    if (duration - c.seconds < MIN_CHAPTER_SECONDS) continue;
    list.push(c);
  }
  return validChapters(list, duration) ? list : null;
}

// The chapters of one video. `user` is the analysis's own request (title,
// description, transcript), so the chapters are written from what the rest of
// the analysis reads. The model is asked only when the description has none.
export async function findChapters(opts: {
  llm: LlmProvider;
  user: string;
  description: string | null | undefined;
  duration: number;
}): Promise<{ chapters: Chapter[] | null; from: "youtube" | "model" | "none"; usage: LlmUsage | null }> {
  const { llm, user, description, duration } = opts;
  if (!Number.isFinite(duration) || duration <= 0) return { chapters: null, from: "none", usage: null };
  const given = descriptionChapters(description, duration);
  if (given) return { chapters: given, from: "youtube", usage: null };
  if (duration < OWN_CHAPTERS_FROM_SECONDS) return { chapters: null, from: "none", usage: null };
  // A failure is thrown: the caller counts what it cost (spentBy) and carries on without chapters.
  const res = await llm.generateStructured({ system: EXTRACTION_SYSTEM, user: `${user}\n\n${ONLY_CHAPTERS}`, schema: ChaptersPart, jsonSchema: chaptersPartJsonSchema, thinking: "low" });
  return { chapters: settleChapters(res.data.chapters, duration), from: "model", usage: res.usage };
}

export async function saveChapters(analysisId: string, chapters: Chapter[] | null): Promise<void> {
  await db.update(analyses).set({ chapters }).where(eq(analyses.id, analysisId));
}
