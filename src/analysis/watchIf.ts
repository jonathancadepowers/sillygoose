import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analyses, analysisItems, type ItemSection } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage } from "../providers/llm/pricing.js";
import { cutToFit } from "./shorten.js";

// The tl;dr box's first part: one plain line, under the label "Only Watch This
// Video If…", that finishes that sentence by saying who the video is worth
// watching for. Its whole job is to save a reader time: from it alone they can
// tell whether the video is for them. It says only who should watch, never who
// should skip. Written from what the whole video covers (its summary and
// everything the analysis found), not from the three best moments alone, so a
// video too thin for three moments still gets one.

// The line's length in characters, counting spaces: one or two short sentences.
export const WATCH_IF_MAX = 220;

const KIND: Record<ItemSection, string> = { tool: "Tool", term: "Term", argument: "Tip" };

const WatchIf = z.object({
  line: z.string().describe(`Finishes the sentence "Only watch this video if…". Starts with "you", lowercase. One or two sentences, at most ${WATCH_IF_MAX} characters in all.`),
});
const watchIfJsonSchema = (() => {
  const j = z.toJSONSchema(WatchIf, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const WATCH_IF_SYSTEM = `You write one line for the top of a page about a video on AI. The page shows it under the label "Only watch this video if…", and your line finishes that sentence. Its job is to save people time: a reader decides from this line alone whether the video is worth their time.

How to write it:
- Start with "you", in lowercase, and finish the sentence: say plainly who the video is worth watching for, meaning what they must be doing, building or wanting to learn for it to repay the time.
- Usually one short sentence, about 120 characters; two at most, and never more than ${WATCH_IF_MAX} characters in all, counting spaces.
- Describe the viewer, not the video: their situation and what they want ("you build…", "you run…", "you are deciding whether…"). Only say "you want to understand…" when the video really is an explainer.
- One reason to watch, the main one. Not a list of the video's topics.
- Be specific to this video: name the actual task, tool or skill it covers. Never generic ("you are interested in AI", "you want to learn more about this topic").
- Declarative, clear and simple. Plain words. No hype words, no exclamation marks, no filler, no praise of the video, and no recap of what happens in it.
- Say only who should watch. Never say who should skip it, who it is not for, or that anyone can skip it.
- Do not repeat the label: begin directly with "you".`;

type Row = { section: ItemSection; name: string; novice: string; role: string | null };

export function watchIfUserPrompt(input: { videoTitle: string | null; channel: string | null; summary: string | null; items: Row[] }): string {
  const lines = input.items.map((r) => `- [${KIND[r.section]}] ${r.name}${r.role === "key" ? " (central to the video)" : ""}: ${r.novice}`);
  return [
    `Video: ${input.videoTitle ?? "(untitled)"}${input.channel ? `, by ${input.channel}` : ""}`,
    input.summary ? `\nSummary:\n${input.summary}` : "",
    lines.length ? `\nWhat the video covers:\n${lines.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// The model's answer as the page shows it, or null when it cannot be used: the label
// it may have repeated is dropped, it starts with a lowercase "you", has no
// exclamation marks, ends with a full stop, and fits WATCH_IF_MAX (whole sentences kept).
export function tidyWatchIf(raw: string): string | null {
  let s = raw.trim().replace(/^["“']+|["”']+$/g, "").trim();
  s = s.replace(/^only\s+watch\s+(?:this\s+)?(?:video\s+)?if\s*/i, "").replace(/^(?:\.{3}|…)\s*/, "").trim();
  s = s.replace(/\s+/g, " ").replace(/!+/g, ".");
  if (!/^you\b/i.test(s)) return null;
  s = `you${s.slice(3)}`;
  if (!/[.?]$/.test(s)) s = `${s.replace(/[,;:\s]+$/, "")}.`;
  if (s.length > WATCH_IF_MAX) s = cutToFit(s, WATCH_IF_MAX);
  return s.length > 12 ? s : null;
}

// Writes and keeps the line for one analysis. Returns whether one was kept.
export async function writeWatchIf(analysisId: string, llm: LlmProvider, video: { title: string | null; channel: string | null }): Promise<{ usage: LlmUsage; written: boolean }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId), columns: { summary: true } });
  // What the video is about first, then the rest, each in the order the video brings it up; never what paid to be there.
  const items = (await db
    .select({ section: analysisItems.section, name: analysisItems.name, novice: analysisItems.novice, role: analysisItems.role })
    .from(analysisItems)
    .where(and(eq(analysisItems.analysisId, analysisId), ne(sql`coalesce(${analysisItems.role}, '')`, "sponsor")))
    .orderBy(sql`case when ${analysisItems.role} = 'key' then 0 else 1 end`, analysisItems.timestampSeconds)
    .limit(80)) as Row[];
  if (!analysis?.summary && items.length === 0) return { usage, written: false };

  const user = watchIfUserPrompt({ videoTitle: video.title, channel: video.channel, summary: analysis?.summary ?? null, items });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await llm.generateStructured({ system: WATCH_IF_SYSTEM, user, schema: WatchIf, jsonSchema: watchIfJsonSchema, thinking: "low" });
    usage = addUsage(usage, res.usage);
    const line = tidyWatchIf(res.data.line);
    if (!line) continue;
    await db.update(analyses).set({ watchIf: line }).where(eq(analyses.id, analysisId));
    return { usage, written: true };
  }
  return { usage, written: false };
}
