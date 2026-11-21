import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analysisItems, entities, itemTags, tags, type EntityKind } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage } from "../providers/llm/pricing.js";
import { entityKey } from "./names.js";

// Tags. Every insight gets exactly three, from one vocabulary shared by the
// whole site, so that the same idea is always the same tag.
//
// It is one model call for a whole analysis, made once all its insights are
// known. The call is shown every tag that already exists (with how often it
// is used) and told to reuse them; what comes back is checked here before
// anything is saved:
//   - a tag is cut down to its key, and a key that exists is that tag;
//   - a plural of an existing tag (or the singular of one) is that tag;
//   - an insight must end with three different tags. One that does not is
//     asked about once more, and left untagged if that fails too.
// A tool or term that an earlier video already tagged takes the same three
// without the model being asked.

export const TAGS_PER_ITEM = 3;
// How many existing tags the model is shown, most used first.
const VOCABULARY_SHOWN = 400;

// "Open-Source" -> "opensource". Letters and digits only.
export function tagKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// The key of the existing tag a proposed one should be, or its own key when
// it is new. Null when it is not usable as a tag at all.
export function settleTag(proposed: string, existing: ReadonlySet<string>): string | null {
  const key = tagKey(proposed);
  if (key.length < 2 || key.length > 24) return null;
  if (existing.has(key)) return key;
  if (key.endsWith("s") && existing.has(key.slice(0, -1))) return key.slice(0, -1);
  if (existing.has(`${key}s`)) return `${key}s`;
  return key;
}

// The three tags of one insight from what the model proposed, or null when
// they do not come to three different usable ones.
export function settleThree(proposed: string[], existing: ReadonlySet<string>): string[] | null {
  const out: string[] = [];
  for (const p of proposed) {
    const key = settleTag(p, existing);
    if (key && !out.includes(key)) out.push(key);
  }
  return out.length >= TAGS_PER_ITEM ? out.slice(0, TAGS_PER_ITEM) : null;
}

const Tagging = z.object({
  items: z.array(
    z.object({
      n: z.number().describe("The insight's number in the request."),
      tags: z.array(z.string()).describe("Exactly three tags for this insight."),
    }),
  ),
});
const taggingJsonSchema = (() => {
  const j = z.toJSONSchema(Tagging, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const TAGGING_SYSTEM = `You give tags to the insights extracted from a technology video. The tags come from one shared vocabulary used across a whole site, so that readers can later find everything about a subject under one tag.

Rules:
- Give every insight exactly three tags, all different.
- The request lists the existing tags, most used first. Use an existing tag whenever one fits, even loosely. Two tags that mean nearly the same thing must never both exist: if "ai" exists, do not create "intelligence" or "artificialintelligence".
- Create a new tag only when no existing tag covers the subject. A new tag is one common English word, lower case, singular, with no spaces, hyphens or punctuation, and general enough to fit many other videos ("database", not "databases" or "vectordatabase").
- When you create a new tag, use that same tag for every other insight in this request it fits.
- A tag names a subject or a kind of thing. Never use the insight's own name as a tag, and never a tag so broad it fits everything ("technology", "software", "thing").
- Order the three from most to least fitting.
- Return only JSON matching the schema, with one entry for every numbered insight.`;

type Row = { id: string; section: string; name: string; novice: string };

function taggingUserPrompt(opts: { videoTitle: string | null; vocabulary: { name: string; uses: number }[]; rows: Row[] }): string {
  const kind: Record<string, string> = { tool: "tool", term: "term", argument: "opinion", tip: "tip" };
  return [
    opts.videoTitle ? `Video: ${opts.videoTitle}` : null,
    "",
    "Existing tags (uses):",
    opts.vocabulary.length ? opts.vocabulary.map((t) => `${t.name} (${t.uses})`).join(", ") : "(none yet)",
    "",
    "Insights:",
    ...opts.rows.map((r, i) => `${i + 1}. [${kind[r.section] ?? r.section}] ${r.name}: ${r.novice}`),
  ]
    .filter((l) => l !== null)
    .join("\n");
}

// Tags every insight of an analysis that has none yet. Returns what the
// model calls used. Safe to run again: tagged insights are left alone.
export async function tagAnalysis(analysisId: string, llm: LlmProvider, videoTitle: string | null): Promise<{ usage: LlmUsage; tagged: number; reused: number; created: number; missed: number }> {
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const all = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId), columns: { id: true, section: true, name: true, novice: true } });
  const done = all.length ? await db.selectDistinct({ id: itemTags.itemId }).from(itemTags).where(inArray(itemTags.itemId, all.map((r) => r.id))) : [];
  const has = new Set(done.map((d) => d.id));
  let todo: Row[] = all.filter((r) => !has.has(r.id));
  const result = { usage, tagged: 0, reused: 0, created: 0, missed: 0 };
  if (!todo.length) return result;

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
    const theirs = await db.select({ tagId: itemTags.tagId, position: itemTags.position }).from(itemTags).where(eq(itemTags.itemId, earlier[0].itemId));
    if (theirs.length !== TAGS_PER_ITEM) continue;
    await db.insert(itemTags).values(theirs.map((t) => ({ itemId: row.id, ...t }))).onConflictDoNothing();
    has.add(row.id);
    result.reused++;
  }
  todo = todo.filter((r) => !has.has(r.id));

  // Ask the model, and once more for any insight whose answer did not hold.
  for (let attempt = 1; attempt <= 2 && todo.length; attempt++) {
    const vocabulary = await db
      .select({ key: tags.key, name: tags.name, uses: sql<number>`count(${itemTags.itemId})::int` })
      .from(tags)
      .leftJoin(itemTags, eq(itemTags.tagId, tags.id))
      .groupBy(tags.id)
      .orderBy(sql`count(${itemTags.itemId}) desc`, tags.name);
    const existing = new Set(vocabulary.map((t) => t.key));
    const res = await llm.generateStructured({
      system: TAGGING_SYSTEM,
      user: taggingUserPrompt({ videoTitle, vocabulary: vocabulary.slice(0, VOCABULARY_SHOWN), rows: todo }),
      schema: Tagging,
      jsonSchema: taggingJsonSchema,
      thinking: "low",
    });
    usage = addUsage(usage, res.usage);

    const settled = new Map<string, string[]>(); // item id -> three tag keys
    for (const answer of res.data.items) {
      const row = todo[answer.n - 1];
      if (!row || settled.has(row.id)) continue;
      // A tag made earlier in this same answer counts as existing for the rest of it.
      const three = settleThree(answer.tags, existing);
      if (!three) continue;
      for (const key of three) existing.add(key);
      settled.set(row.id, three);
    }
    const wanted = [...new Set([...settled.values()].flat())];
    if (wanted.length) {
      const known = new Set(vocabulary.map((t) => t.key));
      const fresh = wanted.filter((key) => !known.has(key));
      if (fresh.length) {
        const made = await db.insert(tags).values(fresh.map((key) => ({ key, name: key }))).onConflictDoNothing().returning({ id: tags.id });
        result.created += made.length;
      }
      const rows = await db.select({ id: tags.id, key: tags.key }).from(tags).where(inArray(tags.key, wanted));
      const idOf = new Map(rows.map((r) => [r.key, r.id]));
      const links = [...settled].flatMap(([itemId, three]) => three.map((key, position) => ({ itemId, tagId: idOf.get(key)!, position })));
      await db.insert(itemTags).values(links).onConflictDoNothing();
    }
    result.tagged += settled.size;
    todo = todo.filter((r) => !settled.has(r.id));
  }
  result.missed = todo.length;
  result.usage = usage;
  return result;
}
