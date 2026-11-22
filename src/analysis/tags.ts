import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analysisItems, entities, itemTags, tags, type EntityKind } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage } from "../providers/llm/pricing.js";
import { entityKey } from "./names.js";

// Tags. A small fixed set of big subjects, so that a tag is worth filtering
// by: "video", not "lipsync"; "coding", not "typescript".
//
// The set is written here, by hand, and the model may only choose from it.
// It never makes a tag: left to add its own it grew a vocabulary of hundreds
// of near-synonyms, most used once, which filtered nothing. Nearly every
// video on the site is about AI, so no tag means "AI"; the tags say what the
// thing is for or about.
//
// An insight gets one tag, the subject it belongs under. A second or third is
// for an insight that belongs just as much under another subject; most have
// one. It is one model call for up to BATCH insights, made once an analysis
// has all of them. A tool or term that an earlier video already tagged takes
// the same tags without the model being asked, so a thing is always filed in
// the same place.
//
// To add a subject, add a line here: it is made in the database the next time
// an analysis is tagged. Do that rarely, and only for a subject many videos
// share and no tag here covers.
export const VOCABULARY: readonly (readonly [name: string, what: string])[] = [
  ["text", "writing, chat, language and documents"],
  ["image", "pictures: making, editing or understanding them"],
  ["video", "video: making, editing or understanding it"],
  ["audio", "voice, speech, music and sound"],
  ["3d", "3D models, virtual worlds and spatial computing"],
  ["coding", "writing software, and tools and languages for programmers"],
  ["agents", "AI that carries out multi-step tasks by itself"],
  ["automation", "workflows, integrations and no-code pipelines that run tasks for you"],
  ["models", "a particular AI model, or a family or release of models"],
  ["theory", "how AI works under the hood: concepts, maths, architecture, training methods"],
  ["benchmarks", "tests, leaderboards and measuring how good a model is"],
  ["prompting", "how to instruct a model: prompts, context, memory"],
  ["open source", "open-source software and openly released models"],
  ["local", "running AI on your own computer or device"],
  ["hardware", "chips, GPUs, computers, phones and other devices"],
  ["infrastructure", "cloud, data centres, APIs, hosting and databases"],
  ["data", "datasets, analytics, spreadsheets and knowledge bases"],
  ["robotics", "robots and machines that act in the physical world"],
  ["science", "mathematics, physics, biology, medicine and other research fields"],
  ["education", "learning, teaching and courses"],
  ["gaming", "video games and game development"],
  ["design", "interface, graphic and product design"],
  ["marketing", "advertising, social media, content creation and audience growth"],
  ["productivity", "notes, email, office work and personal organisation"],
  ["search", "web search, browsing and finding information"],
  ["security", "hacking, privacy and cyber defence"],
  ["safety", "AI risk, alignment, misuse and trust"],
  ["policy", "law, regulation, government and geopolitics"],
  ["business", "companies, startups, money, pricing and the AI industry"],
  ["work", "jobs, careers, hiring and skills"],
  ["society", "culture, ethics, media and everyday life"],
];

export const MOST_TAGS = 3;
// Of the insights tagged in one request, at most one in this many keeps a second tag.
const SECOND_TAG_ONE_IN = 7;
const BATCH = 80;

// "Open-Source" -> "opensource". Letters and digits only.
export function tagKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}
const KNOWN = new Map(VOCABULARY.map(([name]) => [tagKey(name), name]));

// The tags of one insight from what the model proposed: those that are in
// the vocabulary, each once, three at most, in the order given. A plural or
// singular of a tag is that tag ("agent", "model"). Null when none is.
export function settleTags(proposed: string[]): string[] | null {
  const out: string[] = [];
  for (const p of proposed) {
    const key = tagKey(p);
    const hit = KNOWN.has(key) ? key : KNOWN.has(`${key}s`) ? `${key}s` : key.endsWith("s") && KNOWN.has(key.slice(0, -1)) ? key.slice(0, -1) : null;
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out.length ? out.slice(0, MOST_TAGS) : null;
}

const Tagging = z.object({
  items: z.array(
    z.object({
      n: z.number().describe("The insight's number in the request."),
      tag: z.string().describe("The one tag from the list that best says what the insight is about."),
      also: z.array(z.string()).describe("Almost always empty. One more tag (two at the very most) only when the insight is just as much about a second, unrelated subject."),
      need: z.number().describe("How much the insight needs what is in also, from 1 (merely related) to 5 (it is equally about both; a reader filtering by the second tag would be surprised not to find it). 0 when also is empty."),
    }),
  ),
});
const taggingJsonSchema = (() => {
  const j = z.toJSONSchema(Tagging, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const TAGGING_SYSTEM = `You file the insights extracted from videos about AI and technology under subject tags, so that a reader can filter a long list down to what they care about.

The tags are a fixed list. Use only tags from it, written exactly as they are here:

${VOCABULARY.map(([name, what]) => `- ${name}: ${what}`).join("\n")}

Rules:
- tag: the ONE tag that best says what the insight is about. Every insight has one.
- also: leave it empty. Fill it only when the insight is truly about two separate subjects at once, so that a reader filtering by either would be surprised not to find it: a tip on prompting a video model is \"video\" and also \"prompting\". Out of ten insights, eight or nine have nothing here. Never add a tag because it is related, or to say what kind of company, licence or medium something has: a video generator that happens to be open source is \"video\", nothing more; a social network is \"marketing\" or \"society\", not both.
- Nearly everything here involves AI, so no tag means "AI". Tag what the thing is for or about: an AI video generator is "video", an AI coding assistant is "coding", a chatbot is "text".
- File a company under what it is known for making; "business" is for insights about companies as businesses: money, strategy, the industry.
- "models" is for general-purpose language models and for points about models as such. A model made for one medium is filed under that medium alone: an image model is "image", a speech model is "audio", a coding model is "coding".
- Every insight gets at least one tag. If nothing fits well, choose the closest.
- Return only JSON matching the schema, with one entry for every numbered insight.`;

type Row = { id: string; section: string; name: string; novice: string };

function taggingUserPrompt(opts: { videoTitle: string | null; rows: Row[] }): string {
  const kind: Record<string, string> = { tool: "tool", term: "term", argument: "tip or opinion" };
  return [opts.videoTitle ? `Video: ${opts.videoTitle}` : null, "", "Insights:", ...opts.rows.map((r, i) => `${i + 1}. [${kind[r.section] ?? r.section}] ${r.name}: ${r.novice}`)].filter((l) => l !== null).join("\n");
}

// The vocabulary's rows in the database, by key; made if they are not there.
async function vocabularyIds(): Promise<Map<string, string>> {
  await db.insert(tags).values(VOCABULARY.map(([name]) => ({ key: tagKey(name), name }))).onConflictDoNothing();
  const rows = await db.select({ id: tags.id, key: tags.key }).from(tags).where(inArray(tags.key, [...KNOWN.keys()]));
  return new Map(rows.map((r) => [r.key, r.id]));
}

// Tags every insight of an analysis that has none yet. Returns what the
// model calls used. Safe to run again: tagged insights are left alone.
export async function tagAnalysis(analysisId: string, llm: LlmProvider, videoTitle: string | null): Promise<{ usage: LlmUsage; tagged: number; reused: number; missed: number }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const all = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId), columns: { id: true, section: true, name: true, novice: true } });
  const done = all.length ? await db.selectDistinct({ id: itemTags.itemId }).from(itemTags).where(inArray(itemTags.itemId, all.map((r) => r.id))) : [];
  const has = new Set(done.map((d) => d.id));
  let todo: Row[] = all.filter((r) => !has.has(r.id));
  const result = { usage, tagged: 0, reused: 0, missed: 0 };
  if (!todo.length) return result;
  const idOf = await vocabularyIds();
  const current = new Set(idOf.values());

  // A tool or term that another video has already tagged keeps those tags.
  for (const row of todo.filter((r) => r.section === "tool" || r.section === "term")) {
    const entity = await db.query.entities.findFirst({ where: and(eq(entities.kind, row.section as EntityKind), eq(entities.key, entityKey(row.name))), columns: { id: true } });
    if (!entity) continue;
    const earlier = await db
      .select({ itemId: itemTags.itemId })
      .from(itemTags)
      .innerJoin(analysisItems, eq(itemTags.itemId, analysisItems.id))
      .where(and(eq(analysisItems.entityId, entity.id), ne(analysisItems.analysisId, analysisId), isNotNull(analysisItems.entityId)))
      .limit(1);
    if (!earlier[0]) continue;
    const theirs = (await db.select({ tagId: itemTags.tagId, position: itemTags.position }).from(itemTags).where(eq(itemTags.itemId, earlier[0].itemId))).filter((t) => current.has(t.tagId));
    if (!theirs.length) continue;
    await db.insert(itemTags).values(theirs.map((t) => ({ itemId: row.id, ...t }))).onConflictDoNothing();
    has.add(row.id);
    result.reused++;
  }
  todo = todo.filter((r) => !has.has(r.id));

  // Ask the model, a batch at a time, and once more for any insight whose answer did not hold.
  for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
    const settled = new Map<string, string[]>(); // item id -> tag keys
    for (let from = 0; from < todo.length; from += BATCH) {
      const rows = todo.slice(from, from + BATCH);
      const res = await llm.generateStructured({ system: TAGGING_SYSTEM, user: taggingUserPrompt({ videoTitle, rows }), schema: Tagging, jsonSchema: taggingJsonSchema, thinking: "low" });
      usage = addUsage(usage, res.usage);
      for (const answer of res.data.items) {
        const row = rows[answer.n - 1];
        const keys = row && !settled.has(row.id) ? settleTags([answer.tag]) : null;
        if (row && keys) settled.set(row.id, keys);
      }
      // A second tag is the exception, and the model hands them out freely. So it
      // also says how much each is needed, and only the strongest are kept: those
      // it rates 4 or 5, and of those no more than one insight in seven.
      const wanted = res.data.items
        .map((a) => ({ row: rows[a.n - 1], also: a.also, need: a.need }))
        .filter((w) => w.row && w.also.length && w.need >= 4 && settled.has(w.row.id))
        .sort((a, b) => b.need - a.need)
        .slice(0, Math.ceil(rows.length / SECOND_TAG_ONE_IN));
      for (const w of wanted) {
        const keys = settleTags([...settled.get(w.row!.id)!, ...w.also]);
        if (keys) settled.set(w.row!.id, keys);
      }
    }
    const links = [...settled].flatMap(([itemId, keys]) => keys.map((key, position) => ({ itemId, tagId: idOf.get(key)!, position })));
    if (links.length) await db.insert(itemTags).values(links).onConflictDoNothing();
    result.tagged += settled.size;
    todo = todo.filter((r) => !settled.has(r.id));
  }
  result.missed = todo.length;
  result.usage = usage;
  return result;
}
