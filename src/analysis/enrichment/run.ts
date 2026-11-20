import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, entities, sources, type EntityKind, type SummaryMention, type WebSource } from "../../db/schema.js";
import { getEnrichmentProvider, LlmError, type LlmProvider, type LlmUsage } from "../../providers/llm/index.js";
import { addUsage } from "../../providers/llm/pricing.js";
import { config } from "../../config.js";
import { PermanentFailure } from "../pipeline.js";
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
// Per-item failures are logged and skipped; the job as a whole only fails if
// nothing could be done.
export async function runEnrichment(analysisId: string, opts: { force?: boolean } = {}): Promise<void> {
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
  if (!analysis) throw new PermanentFailure(`analysis ${analysisId} not found`);
  if (analysis.status !== "complete") throw new PermanentFailure(`analysis ${analysisId} is ${analysis.status}, not complete`);
  if (analysis.enrichmentStatus === "complete" && !opts.force) return;
  const source = (await db.query.sources.findFirst({ where: eq(sources.id, analysis.sourceId) }))!;
  const items = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId) });

  await db.update(analyses).set({ enrichmentStatus: "running", enrichmentError: null }).where(eq(analyses.id, analysisId));
  console.log(`[enrich] ${analysisId} -> running (${items.length} items)`);

  const llm = getEnrichmentProvider();
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  let failures = 0;
  let done = 0;
  const ctx = { videoTitle: source.title, channel: source.channelName };

  // 1. Attach every tool/term item to its entity (creating entities as needed).
  const entityItems = items.filter((i) => i.section === "tool" || i.section === "term");
  const entityByItem = new Map<string, Entity>();
  for (const it of entityItems) {
    const ent = await findOrCreateEntity(it.section as EntityKind, it.name);
    entityByItem.set(it.id, ent);
    if (it.entityId !== ent.id) await db.update(analysisItems).set({ entityId: ent.id }).where(eq(analysisItems.id, it.id));
  }

  // 2. Enrich stale entities, one call each, with a small concurrency cap.
  const staleMs = config.ENTITY_REFRESH_DAYS * 24 * 3600 * 1000;
  const toEnrich = new Map<string, { entity: Entity; context: string }>();
  const consider = (ent: Entity, context: string) => {
    const stale = !ent.enrichedAt || Date.now() - ent.enrichedAt.getTime() > staleMs;
    if ((stale || opts.force) && !toEnrich.has(ent.id)) toEnrich.set(ent.id, { entity: ent, context });
  };
  for (const it of entityItems) consider(entityByItem.get(it.id)!, it.novice);

  // The people, organizations and products the summary names get a link the
  // same way. A company or product shares its entity with the Tools section.
  const mentions: SummaryMention[] = [];
  for (const m of analysis.summaryMentions ?? []) {
    const ent = await findOrCreateEntity(m.kind === "person" ? "person" : "tool", m.text);
    mentions.push({ ...m, entityId: ent.id });
    consider(ent, analysis.summary ?? m.text);
  }
  if (mentions.length) await db.update(analyses).set({ summaryMentions: mentions }).where(eq(analyses.id, analysisId));

  await mapLimit([...toEnrich.values()], config.ENRICHMENT_CONCURRENCY, async ({ entity, context }) => {
    try {
      usage = addUsage(usage, await enrichEntity(llm, entity, context, ctx.videoTitle));
      done++;
    } catch (err) {
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[enrich] entity "${entity.name}" failed: ${msg}`);
      await db.update(entities).set({ enrichmentError: msg, updatedAt: new Date() }).where(eq(entities.id, entity.id));
      if (err instanceof LlmError && !err.retryable) return;
    }
  });

  // 3. Assess arguments and tips per item.
  const toAssess = items.filter((i) => (i.section === "argument" || i.section === "tip") && (opts.force || !i.enrichedAt));
  await mapLimit(toAssess, config.ENRICHMENT_CONCURRENCY, async (it) => {
    try {
      usage = addUsage(usage, await assessItem(llm, it, ctx));
      done++;
    } catch (err) {
      failures++;
      console.warn(`[enrich] ${it.section} "${it.name}" failed: ${err instanceof Error ? err.message : err}`);
    }
  });

  const total = toEnrich.size + toAssess.length;
  const failed = total > 0 && done === 0;
  await db
    .update(analyses)
    .set({
      enrichmentStatus: failed ? "failed" : "complete",
      enrichmentError: failures ? `${failures} of ${total} lookups failed` : null,
      enrichmentUsage: addUsage(opts.force ? {} : (analysis.enrichmentUsage ?? {}), usage),
      enrichedAt: new Date(),
    })
    .where(eq(analyses.id, analysisId));
  console.log(`[enrich] ${analysisId} -> ${failed ? "failed" : "complete"} (${done}/${total} ok, ${usage.searchQueries} searches, ${usage.totalTokens} tokens)`);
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

// "Claude Code", "claude code", "Claude-Code" all map to one entity.
export function entityKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[‘’'"`]/g, "")
    .replace(/[\s_\-]+/g, " ")
    .replace(/[^\p{L}\p{N} .+#/]/gu, "")
    .trim();
}

async function findOrCreateEntity(kind: EntityKind, name: string): Promise<Entity> {
  const key = entityKey(name);
  const existing = await db.query.entities.findFirst({ where: and(eq(entities.kind, kind), eq(entities.key, key)) });
  if (existing) return existing;
  await db.insert(entities).values({ kind, key, name }).onConflictDoNothing();
  return (await db.query.entities.findFirst({ where: and(eq(entities.kind, kind), eq(entities.key, key)) }))!;
}

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]!);
  });
  await Promise.all(workers);
}

export async function loadEntities(ids: string[]): Promise<Map<string, Entity>> {
  if (!ids.length) return new Map();
  const rows = await db.query.entities.findMany({ where: inArray(entities.id, ids) });
  return new Map(rows.map((r) => [r.id, r]));
}
