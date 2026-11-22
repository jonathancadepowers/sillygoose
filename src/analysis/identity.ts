import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { analysisItems, entities, type EntityKind } from "../db/schema.js";
import type { LlmProvider, LlmUsage } from "../providers/llm/index.js";
import { addUsage, spentBy } from "../providers/llm/pricing.js";
import { entityKey } from "./names.js";

// Identity: which insights are the same thing under different names.
//
// Every insight belongs to an entity (the thing it is about), found by its
// cleaned-up name. That alone misses "GPT-4o" against "OpenAI's GPT 4o", and
// two wordings of one opinion. So each new entity is also compared by
// meaning with the ones already known:
//   1. its name is turned into numbers (an
//      embedding), and the closest known entities of its group are found;
//   2. if any is close enough to be worth asking about, the model is asked
//      once whether the new one is the same thing as one of them;
//   3. a yes is stored as `same_as`, pointing at the older entity.
// Each entity is compared once, ever, so the cost falls on what is new to
// the whole site. A wrong yes would hide the wrong thing from someone, so
// nothing is merged on closeness alone and the model is told to say no when
// unsure. A merge is a pointer, and can be undone by clearing it.

type Entity = typeof entities.$inferSelect;

// A tool in one video is a term in the next, so the two are compared
// together. Tips and takes are compared only with each other.
const GROUPS: EntityKind[][] = [["tool", "term"], ["argument"]];
// Closeness runs from 0 to 1, and with this embedding model unrelated names
// already score about 0.8. Measured on the first 190 tools and terms, 0.9
// let through under 1 pair in 100, and every true pair seen was above 0.93.
export const CLOSE_ENOUGH_TO_ASK = 0.9;
const CANDIDATES = 3;
const ASK_AT_ONCE = 40;

// The entity others point at, or itself.
export const canonicalId = (e: { id: string; sameAs: string | null }): string => e.sameAs ?? e.id;

export async function findOrCreateEntity(kind: EntityKind, name: string, about: string | null = null): Promise<Entity> {
  const key = entityKey(name);
  const where = and(eq(entities.kind, kind), eq(entities.key, key));
  const existing = await db.query.entities.findFirst({ where });
  if (existing) return existing;
  await db.insert(entities).values({ kind, key, name, about }).onConflictDoNothing();
  return (await db.query.entities.findFirst({ where }))!;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length && i < b.length; i++) {
    dot += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

// The known entities closest in meaning, nearest first, that are worth asking about.
export function nearest<T extends { embedding: number[] }>(to: number[], known: T[], atLeast = CLOSE_ENOUGH_TO_ASK, most = CANDIDATES): { entity: T; closeness: number }[] {
  return known
    .map((entity) => ({ entity, closeness: cosine(to, entity.embedding) }))
    .filter((c) => c.closeness >= atLeast)
    .sort((a, b) => b.closeness - a.closeness)
    .slice(0, most);
}

const Judgement = z.object({
  items: z.array(
    z.object({
      n: z.number().int().describe("The number of the new item."),
      same: z.number().int().describe("The number of the candidate it is the same thing as, or 0 when it is none of them."),
    }),
  ),
});
const judgementJsonSchema = (() => {
  const j = z.toJSONSchema(Judgement, { target: "draft-7" }) as Record<string, unknown>;
  delete j.$schema;
  return j;
})();

export const IDENTITY_SYSTEM = `You decide whether items extracted from different technology videos are the same thing under different names. A reader who hides one item never wants to see "the same thing" again, so a wrong "same" hides something they have not seen. When unsure, answer 0.

Each new item comes with up to three numbered candidates. Answer with the number of the candidate that is the same thing, or 0.

For a tool or term, "the same" means one product, company, model, technique or concept:
- Same: different spelling, an abbreviation and its long form, the name with and without its maker ("ChatGPT" and "OpenAI's ChatGPT"), singular and plural.
- Not the same: a company and one of its products ("Google" and "Gemini"), two versions or tiers of a product ("GPT-4" and "GPT-5"), a general idea and one kind of it ("neural network" and "transformer"), things that are merely related or compete.

A point is an opinion, a prediction or a piece of advice. For a point, "the same" means the same claim or the same advice: someone who agrees with one must agree with the other, and following one is following the other. An opinion and a piece of advice that come to the same thing ("X is the best way to do Y" and "Use X to do Y") are the same. The same subject with a different point, a broader or narrower claim, or different advice about the same tool, is not the same.

Return only JSON matching the schema, with one entry for every numbered new item.`;

const LABEL: Record<EntityKind, string> = { tool: "tool", term: "term", person: "person", argument: "point" };
const line = (e: { kind: EntityKind; name: string; about: string | null }): string => `[${LABEL[e.kind]}] ${e.name}${e.about ? `: ${e.about}` : ""}`;

export type IdentityResult = { usage: LlmUsage; attached: number; compared: number; asked: number; merged: number };

// Gives every insight of an analysis its entity (pass null to skip that),
// then compares every entity not yet compared with the ones already known.
// Safe to run again.
export async function settleIdentities(analysisId: string | null, llm: LlmProvider): Promise<IdentityResult> {
  const result: IdentityResult = { usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 }, attached: 0, compared: 0, asked: 0, merged: 0 };

  if (analysisId) {
    const items = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId), columns: { id: true, section: true, name: true, novice: true, entityId: true } });
    for (const it of items) {
      const ent = await findOrCreateEntity(it.section, it.name, it.novice);
      if (!ent.about) await db.update(entities).set({ about: it.novice }).where(eq(entities.id, ent.id));
      if (it.entityId !== ent.id) {
        await db.update(analysisItems).set({ entityId: ent.id }).where(eq(analysisItems.id, it.id));
        result.attached++;
      }
    }
  }

  for (const kinds of GROUPS) {
    // The oldest first, so that an older entity is the one a newer points at.
    const todo = await db.query.entities.findMany({ where: and(inArray(entities.kind, kinds), isNull(entities.matchedAt)), orderBy: asc(entities.createdAt) });
    if (!todo.length) continue;
    const vectors = await llm.embed(todo.map((e) => e.name));
    const known = (
      await db
        .select({ id: entities.id, kind: entities.kind, name: entities.name, about: entities.about, embedding: entities.embedding })
        .from(entities)
        .where(and(inArray(entities.kind, kinds), isNotNull(entities.matchedAt), isNull(entities.sameAs), isNotNull(entities.embedding)))
    ).map((e) => ({ ...e, embedding: e.embedding! }));

    // Each new entity's candidates. One compared earlier in this same round
    // is known to the ones after it.
    const questions: { entity: Entity; embedding: number[]; candidates: (typeof known)[number][] }[] = [];
    todo.forEach((entity, i) => {
      const embedding = vectors[i]!;
      questions.push({ entity, embedding, candidates: nearest(embedding, known).map((c) => c.entity) });
      known.push({ id: entity.id, kind: entity.kind, name: entity.name, about: entity.about, embedding });
    });

    // Ask about those that have candidates. An answer that does not arrive
    // leaves its entity for the next run.
    const sameAs = new Map<string, string>(); // new entity -> the one it is
    const unanswered = new Set<string>();
    const open = questions.filter((q) => q.candidates.length > 0);
    for (let i = 0; i < open.length; i += ASK_AT_ONCE) {
      const batch = open.slice(i, i + ASK_AT_ONCE);
      const user = batch.map((q, n) => [`${n + 1}. New: ${line(q.entity)}`, ...q.candidates.map((c, k) => `   Candidate ${k + 1}: ${line(c)}`)].join("\n")).join("\n\n");
      try {
        const res = await llm.generateStructured({ system: IDENTITY_SYSTEM, user, schema: Judgement, jsonSchema: judgementJsonSchema, thinking: "low" });
        result.usage = addUsage(result.usage, res.usage);
        const answered = new Set<number>();
        for (const a of res.data.items) {
          const q = batch[a.n - 1];
          if (!q || answered.has(a.n)) continue;
          answered.add(a.n);
          const pick = q.candidates[a.same - 1];
          if (pick) sameAs.set(q.entity.id, pick.id);
        }
        batch.forEach((q, n) => {
          if (!answered.has(n + 1)) unanswered.add(q.entity.id);
        });
      } catch (err) {
        result.usage = addUsage(result.usage, spentBy(err));
        console.warn(`[identity] could not ask about ${batch.length} entities: ${err instanceof Error ? err.message : String(err)}`);
        for (const q of batch) unanswered.add(q.entity.id);
      }
      result.asked += batch.length;
    }

    // Follow a pointer to its end: the candidate may itself have just been
    // judged another name for something older.
    const root = (id: string): string => {
      for (let hops = 0; hops < 10 && sameAs.has(id); hops++) id = sameAs.get(id)!;
      return id;
    };
    const now = new Date();
    for (const q of questions) {
      if (unanswered.has(q.entity.id)) {
        await db.update(entities).set({ embedding: q.embedding }).where(eq(entities.id, q.entity.id));
        continue;
      }
      const target = sameAs.has(q.entity.id) ? root(q.entity.id) : null;
      // Only if nothing settled it meanwhile: another video's lookup, running at the same time, may have
      // just set its name right (names.ts), and that must not be undone by this older reading of it.
      await db.update(entities).set({ embedding: q.embedding, sameAs: target, matchedAt: now, updatedAt: now }).where(and(eq(entities.id, q.entity.id), isNull(entities.matchedAt)));
      result.compared++;
      if (target) result.merged++;
    }
  }
  return result;
}
