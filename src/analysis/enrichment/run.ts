import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, entities, sources, type EntityKind, type SummaryMention, type WebSource } from "../../db/schema.js";
import { getEnrichmentProvider, LlmError, type LlmProvider, type LlmUsage } from "../../providers/llm/index.js";
import { addUsage } from "../../providers/llm/pricing.js";
import { config } from "../../config.js";
import { PermanentFailure } from "../pipeline.js";
import { entityKey } from "../names.js";

export { entityKey };
import { host, resolveSources, verifyLink } from "../links.js";
import {
  ArgumentAssessment,
  argumentAssessmentJsonSchema,
  EntityEnrichment,
  entityEnrichmentJsonSchema,
  TipAssessment,
  tipAssessmentJsonSchema,
} from "./schema.js";
import { ARGUMENT_SYSTEM, assessmentUserPrompt, ENTITY_SYSTEM, entityUserPrompt, TIP_SYSTEM } from "./prompts.js";

type Item = typeof analysisItems.$inferSelect;
type Entity = typeof entities.$inferSelect;

// Pass 2. Tools and terms, and the names the summary mentions, each get a
// link, looked up once per entity (shared across every video that mentions
// it, refreshed after ENTITY_REFRESH_DAYS). Arguments and tips are assessed
// per item, in the context of their video.
//
// It starts as soon as extraction does and follows the items in: it works
// through whatever exists, then looks again, until the extraction (and its
// second sweep) has finished and nothing is left. Each result is saved as it
// arrives, so the page can show links and verdicts one row at a time.
// Per-item failures are logged and skipped; the job as a whole only fails if
// nothing could be done.
export async function runEnrichment(analysisId: string, opts: { force?: boolean } = {}): Promise<void> {
  let analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
  if (!analysis) throw new PermanentFailure(`analysis ${analysisId} not found`);
  if (analysis.status === "failed") return;
  if (analysis.enrichmentStatus === "complete" && !opts.force) return;
  const source = (await db.query.sources.findFirst({ where: eq(sources.id, analysis.sourceId) }))!;

  await db.update(analyses).set({ enrichmentStatus: "running", enrichmentError: null, checkDone: 0, checkTotal: 0 }).where(eq(analyses.id, analysisId));
  console.log(`[enrich] ${analysisId} -> running`);

  const llm = getEnrichmentProvider();
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  let failures = 0;
  let done = 0;
  let total = 0;
  const staleMs = config.ENTITY_REFRESH_DAYS * 24 * 3600 * 1000;
  const began = Date.now();
  const entityByItem = new Map<string, Entity>();
  const seenEntities = new Set<string>(); // looked up, or found fresh, in this run
  const seenItems = new Set<string>();
  let mentionsDone = false;
  // Progress, for the page: lookups finished out of those known so far.
  const report = () => db.update(analyses).set({ checkDone: done, checkTotal: total }).where(eq(analyses.id, analysisId));

  const lookUp = (entity: Entity, context: string, videoTitle: string | null) => async () => {
    try {
      usage = addUsage(usage, await enrichEntity(llm, entity, context, videoTitle));
    } catch (err) {
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[enrich] entity "${entity.name}" failed: ${msg}`);
      await db.update(entities).set({ enrichmentError: msg, updatedAt: new Date() }).where(eq(entities.id, entity.id));
    }
    done++;
    await report();
  };
  const assess = (it: Item, ctx: { videoTitle: string | null; channel: string | null }) => async () => {
    try {
      usage = addUsage(usage, await assessItem(llm, it, ctx));
    } catch (err) {
      failures++;
      console.warn(`[enrich] ${it.section} "${it.name}" failed: ${err instanceof Error ? err.message : err}`);
    }
    done++;
    await report();
  };

  // A pool of lookups, fed as the extraction produces items. `scan` queues a
  // lookup for everything that has appeared since it last looked, and says
  // whether more may still come. Each of the pool's hands takes the next
  // queued lookup, and stops once nothing is queued and nothing more can
  // come. (So the first items are being looked up while the rest are still
  // being extracted, and no lookup waits for a batch.)
  const queue: (() => Promise<void>)[] = [];
  let stopped = false;
  const scan = async (): Promise<boolean> => {
    analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
    if (!analysis || analysis.status === "failed") {
      stopped = true;
      return false;
    }
    const ctx = { videoTitle: source.title, channel: source.channelName };
    const items = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId) });
    let added = 0;
    const add = (job: () => Promise<void>) => {
      queue.push(job);
      added++;
    };
    const consider = (ent: Entity, context: string) => {
      if (seenEntities.has(ent.id)) return;
      seenEntities.add(ent.id);
      const stale = !ent.enrichedAt || Date.now() - ent.enrichedAt.getTime() > staleMs;
      if (stale || opts.force) add(lookUp(ent, context, ctx.videoTitle));
    };

    // Attach every tool and term to its entity (creating entities as needed).
    for (const it of items) {
      if (it.section !== "tool" && it.section !== "term") continue;
      let ent = entityByItem.get(it.id);
      if (!ent) {
        ent = await findOrCreateEntity(it.section as EntityKind, it.name);
        entityByItem.set(it.id, ent);
        if (it.entityId !== ent.id) await db.update(analysisItems).set({ entityId: ent.id }).where(eq(analysisItems.id, it.id));
      }
      consider(ent, it.novice);
    }

    // The people, organizations and products the summary names get a link the
    // same way, once the summary exists. A company or product shares its
    // entity with the Tools section.
    if (!mentionsDone && analysis.summary) {
      mentionsDone = true;
      const mentions: SummaryMention[] = [];
      for (const m of analysis.summaryMentions ?? []) {
        const ent = await findOrCreateEntity(m.kind === "person" ? "person" : "tool", m.text);
        mentions.push({ ...m, entityId: ent.id });
        consider(ent, analysis.summary);
      }
      if (mentions.length) await db.update(analyses).set({ summaryMentions: mentions }).where(eq(analyses.id, analysisId));
    }

    // Arguments and tips are assessed one by one.
    for (const it of items) {
      if ((it.section !== "argument" && it.section !== "tip") || seenItems.has(it.id)) continue;
      seenItems.add(it.id);
      if (opts.force || !it.enrichedAt) add(assess(it, ctx));
    }

    if (added) {
      total += added;
      await report();
    }
    return analysis.status !== "complete" || analysis.parts?.sweep === "working";
  };
  // The looking goes on by itself, about once a second, for as long as more
  // may come: it must not wait for a free hand, because it is also what ties
  // each new tool and term to its entity (and so to a link we already hold).
  let lookingOver = false;
  const watcher = (async () => {
    for (;;) {
      const moreMayCome = await scan();
      if (!moreMayCome || stopped || Date.now() - began > 20 * 60_000) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    lookingOver = true;
  })();
  const hand = async () => {
    for (;;) {
      const job = queue.shift();
      if (job) await job();
      else if (lookingOver) return;
      else await new Promise((r) => setTimeout(r, 250));
    }
  };
  await Promise.all([watcher, ...Array.from({ length: config.ENRICHMENT_CONCURRENCY }, hand)]);

  const failed = total > 0 && done === failures;
  await db
    .update(analyses)
    .set({
      enrichmentStatus: failed ? "failed" : "complete",
      enrichmentError: failures ? `${failures} of ${total} lookups failed` : null,
      enrichmentUsage: addUsage(opts.force ? {} : (analysis?.enrichmentUsage ?? {}), usage),
      enrichedAt: new Date(),
      checkDone: done,
      checkTotal: total,
    })
    .where(eq(analyses.id, analysisId));
  console.log(`[enrich] ${analysisId} -> ${failed ? "failed" : "complete"} (${done - failures}/${total} ok, ${usage.searchQueries} searches, ${usage.totalTokens} tokens)`);
  if (failed) throw new Error(`enrichment: all ${total} lookups failed`); // retryable
}

async function enrichEntity(llm: LlmProvider, entity: Entity, context: string, videoTitle: string | null): Promise<LlmUsage> {
  const res = await llm.generateStructured({
    system: ENTITY_SYSTEM,
    user: entityUserPrompt({ kind: entity.kind, name: entity.name, context, videoTitle }),
    schema: EntityEnrichment,
    jsonSchema: entityEnrichmentJsonSchema,
    grounding: true,
    maxOutputTokens: 4096,
  });
  const sources = await resolveSources(res.sources);
  const link = await acceptLink(res.data.link, sources);
  await db
    .update(entities)
    .set({
      link,
      sources,
      enrichmentModel: res.model,
      enrichedAt: new Date(),
      enrichmentError: null,
      updatedAt: new Date(),
    })
    .where(eq(entities.id, entity.id));
  return res.usage;
}

// A proposed link is kept only if the page exists now and its host appears
// among the pages the search actually returned (grounding chunk titles are
// domains, so they count too). Otherwise no link.
async function acceptLink(proposed: string | null, sources: WebSource[]): Promise<string | null> {
  if (!proposed) return null;
  const final = await verifyLink(proposed);
  if (!final) return null;
  const h = host(final);
  if (!h) return null;
  const grounded = sources.some((s) => {
    const sh = host(s.url);
    const th = s.title?.replace(/^www\./, "").toLowerCase() ?? "";
    const related = (a: string | null, b: string) => !!a && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));
    return related(sh, h) || related(th || null, h);
  });
  return grounded ? final : null;
}

async function assessItem(llm: LlmProvider, it: Item, ctx: { videoTitle: string | null; channel: string | null }): Promise<LlmUsage> {
  const isArg = it.section === "argument";
  const user = assessmentUserPrompt({ section: isArg ? "argument" : "tip", name: it.name, explanation: it.novice, context: it.context, ...ctx });
  const common = { user, grounding: true, maxOutputTokens: 4096 };
  const res = isArg
    ? await llm.generateStructured({ ...common, system: ARGUMENT_SYSTEM, schema: ArgumentAssessment, jsonSchema: argumentAssessmentJsonSchema })
    : await llm.generateStructured({ ...common, system: TIP_SYSTEM, schema: TipAssessment, jsonSchema: tipAssessmentJsonSchema });
  await db
    .update(analysisItems)
    .set({
      assessmentVerdict: res.data.verdict,
      assessment: res.data.assessment,
      enrichedAt: new Date(),
    })
    .where(eq(analysisItems.id, it.id));
  return res.usage;
}

async function findOrCreateEntity(kind: EntityKind, name: string): Promise<Entity> {
  const key = entityKey(name);
  const existing = await db.query.entities.findFirst({ where: and(eq(entities.kind, kind), eq(entities.key, key)) });
  if (existing) return existing;
  await db.insert(entities).values({ kind, key, name }).onConflictDoNothing();
  return (await db.query.entities.findFirst({ where: and(eq(entities.kind, kind), eq(entities.key, key)) }))!;
}

export async function loadEntities(ids: string[]): Promise<Map<string, Entity>> {
  if (!ids.length) return new Map();
  const rows = await db.query.entities.findMany({ where: inArray(entities.id, ids) });
  return new Map(rows.map((r) => [r.id, r]));
}
