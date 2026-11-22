import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client.js";
import { analyses, analysisItems, entities, sources, type EntityKind, type SummaryMention, type WebSource } from "../../db/schema.js";
import { getEnrichmentProvider, LlmError, type LlmProvider, type LlmUsage } from "../../providers/llm/index.js";
import { addUsage, spentBy } from "../../providers/llm/pricing.js";
import { config } from "../../config.js";
import { PermanentFailure } from "../pipeline.js";
import { entityKey } from "../names.js";
import { findOrCreateEntity } from "../identity.js";

export { entityKey };
import { resolveSources } from "../links.js";
import { chooseLink, nameCorrected, searchReturned } from "./choose.js";
import { renameThing } from "../../web/names.js";
import { EntityEnrichment, entityEnrichmentJsonSchema, KnownMany, knownManyJsonSchema, Picked, pickedJsonSchema } from "./schema.js";
import { ENTITY_SYSTEM, entityUserPrompt, KNOWN_MANY_SYSTEM, knownManyUserPrompt, PICK_SYSTEM, pickUserPrompt } from "./prompts.js";
import { webSearch, webSearchReady } from "../../providers/search/brave.js";

type Entity = typeof entities.$inferSelect;
const NO_LINK_RETRY_MS = 6 * 3600 * 1000;

// Pass 2. Tools and terms, and the names the summary mentions, each get a
// link, looked up once per entity (shared across every video that mentions
// it, refreshed after ENTITY_REFRESH_DAYS). Takes and tips need nothing from
// the web and are left as they were found.
//
// It starts as soon as extraction does and follows the items in: it works
// through whatever exists, then looks again, until the extraction (and its
// second sweep) has finished and nothing is left. Each result is saved as it
// arrives, so the page can show links one row at a time.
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
  let mentionsDone = false;
  // Progress, for the page: lookups finished out of those known so far.
  const report = () => db.update(analyses).set({ checkDone: done, checkTotal: total }).where(eq(analyses.id, analysisId));

  const description = typeof source.metadata?.description === "string" ? source.metadata.description : null;
  const lookUp = (entity: Entity, context: string, query?: string | null, proposal?: { name: string; link: string }) => async () => {
    try {
      // Awaited first, then added: several lookups run at once, and adding across the
      // wait made each one overwrite the others' totals (the cost shown was a fraction of the real one).
      const spent = await enrichEntity(llm, entity, context, source.title, description, { knownTried: true, query, proposal });
      usage = addUsage(usage, spent);
    } catch (err) {
      usage = addUsage(usage, spentBy(err));
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[enrich] entity "${entity.name}" failed: ${msg}`);
      await db.update(entities).set({ enrichmentError: msg, updatedAt: new Date() }).where(eq(entities.id, entity.id));
    }
    done++;
    await report();
  };
  // A list of things at once: the one cheap call for all of them, then a
  // search of its own for each it left without a link.
  const lookUpMany = (batch: Pending[]) => async () => {
    let left = batch;
    let proposed = new Map<string, { name: string; link: string }>();
    try {
      const got = await knowMany(llm, batch, source.title, description);
      proposed = got.proposed;
      usage = addUsage(usage, got.usage);
      left = batch.filter((p) => !got.settled.has(p.entity.id));
      done += batch.length - left.length;
      await report();
    } catch (err) {
      usage = addUsage(usage, spentBy(err));
      console.warn(`[enrich] the first look at ${batch.length} things failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    for (const p of left) queue.push(lookUp(p.entity, p.context, p.query, proposed.get(p.entity.id)));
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
    const items = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId) });
    const fresh: Pending[] = [];
    const consider = (ent: Entity, context: string, query?: string | null) => {
      if (seenEntities.has(ent.id)) return;
      seenEntities.add(ent.id);
      // A link is good for ENTITY_REFRESH_DAYS. A tool that came back with none is tried again
      // after a few hours: the lookup has got better since, and a new product gets its site.
      const age = ent.enrichedAt ? Date.now() - ent.enrichedAt.getTime() : Infinity;
      const stale = age > staleMs || (!ent.link && age > NO_LINK_RETRY_MS);
      if (stale || opts.force) fresh.push({ entity: ent, context, query });
    };

    // Attach every tool and term to its entity (creating entities as needed).
    for (const it of items) {
      if (it.section !== "tool" && it.section !== "term") continue;
      // A frontier lab's model has its place on the Frontier Models page: no link is looked up.
      if (it.lab) continue;
      let ent = entityByItem.get(it.id);
      if (!ent) {
        ent = await findOrCreateEntity(it.section as EntityKind, it.name);
        entityByItem.set(it.id, ent);
        if (it.entityId !== ent.id) await db.update(analysisItems).set({ entityId: ent.id }).where(eq(analysisItems.id, it.id));
      }
      // A term is tied to its thing (so that hiding and naming work) and no more: the page offers a web search for it.
      if (it.section === "tool") consider(ent, it.novice, it.search);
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

    if (fresh.length) {
      for (let at = 0; at < fresh.length; at += 20) queue.push(lookUpMany(fresh.slice(at, at + 20)));
      total += fresh.length;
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
  // A job may queue more (a list's leftovers), so a hand only goes home once none is at work.
  let busy = 0;
  const hand = async () => {
    for (;;) {
      const job = queue.shift();
      if (job) {
        busy++;
        try {
          await job();
        } finally {
          busy--;
        }
      } else if (lookingOver && busy === 0) return;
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
  console.log(`[enrich] ${analysisId} -> ${failed ? "failed" : "complete"} (${done - failures}/${total} ok, ${(usage.searchQueries ?? 0) + (usage.webSearches ?? 0)} searches, ${usage.totalTokens} tokens)`);
  if (failed) throw new Error(`enrichment: all ${total} lookups failed`); // retryable
}

// Looking a thing up, the cheap ways first.
//   1. Without a web search: the model says whether it already knows the
//      thing for certain, and its address. A video's whole list goes in one
//      call (knowMany). Each address goes through the same checks as any
//      other (the page exists, and its address or its own title names the
//      thing). Most well-known things end here.
//   2. Tools only, and only if that gave nothing we could keep: a plain web
//      search, and a small call to say which result is the tool's own page.
//      (With no search key set, the model's own web search, which costs many
//      times more.) A person the model does not know goes without a link.
// Terms, tips and takes are not looked up at all: the page gives each a web
// search, written by the extraction (analysis_items.search).

// `query`: the web search the extraction wrote for it, when it wrote one.
export type Pending = { entity: Entity; context: string; query?: string | null };
// What the model said it knew of a thing, where that could not be kept on its own evidence.
type Proposal = { name: string; link: string };

const linksIn = (description: string | null): WebSource[] =>
  (description?.match(/https?:\/\/[^\s<>"')\]]+/g) ?? []).slice(0, 40).map((url) => ({ url: url.replace(/[.,;:!?]+$/, ""), title: null }));

async function keepLink(entity: Entity, official: string, choice: Awaited<ReturnType<typeof chooseLink>>, sources: WebSource[], model: string | null): Promise<void> {
  await db
    .update(entities)
    // A link we already hold is not thrown away because this look found none.
    .set({ link: choice.link ?? entity.link, ...(choice.link || !entity.link ? { sources } : {}), ...(model ? { enrichmentModel: model } : {}), enrichedAt: new Date(), enrichmentError: null, updatedAt: new Date() })
    .where(eq(entities.id, entity.id));
  // The captions misheard its name, and the page we kept shows what it is
  // really called: it goes by that from now on, with the misheard name as a
  // nickname (see src/web/names.ts). Only tools and terms have names to set.
  if (entity.kind === "tool" && !entity.sameAs && nameCorrected(entity.name, official, choice)) {
    console.log(`[enrich] "${entity.name}" is properly "${official}" (${choice.link})`);
    await renameThing(entity.id, official).catch((err) => console.warn(`[enrich] could not rename "${entity.name}":`, err));
  }
}

// Step 1 for many at once. Says which of them now have a link.
export async function knowMany(llm: LlmProvider, batch: Pending[], videoTitle: string | null, description: string | null): Promise<{ settled: Set<string>; proposed: Map<string, Proposal>; usage: LlmUsage }> {
  const linked = linksIn(description);
  const res = await llm.generateStructured({
    system: KNOWN_MANY_SYSTEM,
    user: knownManyUserPrompt({ items: batch.map((p) => ({ kind: p.entity.kind, name: p.entity.name, context: p.context })), videoTitle, description }),
    schema: KnownMany,
    jsonSchema: knownManyJsonSchema,
    thinking: "low",
    maxOutputTokens: 8192,
  });
  const settled = new Set<string>();
  const proposed = new Map<string, Proposal>();
  await Promise.all(
    res.data.items.map(async (it) => {
      const p = batch[it.n - 1];
      if (!p || !it.known || !it.link || settled.has(p.entity.id)) return;
      const official = it.name.trim() || p.entity.name;
      const choice = await chooseLink([...new Set([p.entity.name, official])], it.link, linked).catch(() => null);
      if (!choice?.link) {
        // Not kept on its own, but worth a second look beside what a search returns.
        proposed.set(p.entity.id, { name: official, link: it.link });
        return;
      }
      settled.add(p.entity.id);
      await keepLink(p.entity, official, choice, [], res.model);
    }),
  );
  return { settled, proposed, usage: res.usage };
}

// One thing, start to finish. `knownTried`: step 1 was already done for it (as part of a list).
export async function enrichEntity(
  llm: LlmProvider,
  entity: Entity,
  context: string,
  videoTitle: string | null,
  description: string | null = null,
  opts: { knownTried?: boolean; query?: string | null; proposal?: Proposal } = {},
): Promise<LlmUsage> {
  let proposal = opts.proposal;
  let usage: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };
  const linked = linksIn(description);
  try {
    return await look();
  } catch (err) {
    // What was spent before it failed is still spent: the error carries the whole of it.
    if (err && typeof err === "object") (err as { usage?: LlmUsage }).usage = addUsage(usage, spentBy(err));
    throw err;
  }

  async function look(): Promise<LlmUsage> {
  if (!opts.knownTried) {
    // A failure here is no failure: the search follows. (But a refusal for want of money is.)
    try {
      const got = await knowMany(llm, [{ entity, context }], videoTitle, description);
      usage = addUsage(usage, got.usage);
      if (got.settled.has(entity.id)) return usage;
      proposal = got.proposed.get(entity.id);
    } catch (err) {
      if (!(err instanceof LlmError) || /spend|RESOURCE_EXHAUSTED|429/i.test(err.message)) throw err;
      usage = addUsage(usage, spentBy(err));
    }
  }

  // Only a tool is searched for. A person the model does not know goes without a link: a search for a name finds too many people.
  if (entity.kind !== "tool") {
    await keepLink(entity, entity.name, { link: null, why: "not known, and not searched for", pageNames: "" }, [], null);
    return usage;
  }

  if (webSearchReady()) {
    // The search the extraction wrote for it (its name and what it is, in a few words); failing that,
    // its name and the opening of its explanation. A long description in the search finds articles, not the site.
    const hint = context.replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
    const results = await webSearch(opts.query?.trim() ? (opts.query.toLowerCase().includes(entity.name.toLowerCase()) ? opts.query : `${entity.name} ${opts.query}`) : `${entity.name} ${hint}`);
    usage = addUsage(usage, { webSearches: 1 });
    const sources: WebSource[] = [...results.map((r) => ({ url: r.url, title: r.title })), ...linked];
    let official = entity.name;
    let proposed: string | null = null;
    let model: string | null = null;
    if (results.length) {
      const res = await llm.generateStructured({ system: PICK_SYSTEM, user: pickUserPrompt({ kind: entity.kind, name: entity.name, context, videoTitle, results }), schema: Picked, jsonSchema: pickedJsonSchema, thinking: "low", maxOutputTokens: 1024 });
      usage = addUsage(usage, res.usage);
      model = res.model;
      official = res.data.name.trim() || entity.name;
      proposed = res.data.pick ? (results[res.data.pick - 1]?.url ?? null) : null;
    }
    const names = [...new Set([entity.name, official, ...(proposal ? [proposal.name] : [])])];
    let choice = await chooseLink(names, proposed, sources);
    // Nothing kept from the search's pick: the page the model said it knew, if the search bears it out.
    if (!choice.link && proposal && searchReturned(proposal.link, sources)) choice = await chooseLink(names, proposal.link, sources);
    await keepLink(entity, official, choice, sources, model);
    return usage;
  }

  // No search of our own: the model's.
  const user = entityUserPrompt({ kind: entity.kind, name: entity.name, context, videoTitle, description });
  const res = await llm.generateStructured({ system: ENTITY_SYSTEM, user, schema: EntityEnrichment, jsonSchema: entityEnrichmentJsonSchema, grounding: true, maxOutputTokens: 4096 });
  usage = addUsage(usage, res.usage);
  const sources = [...(await resolveSources(res.sources)), ...linked];
  const official = (res.data.name ?? "").trim() || entity.name;
  await keepLink(entity, official, await chooseLink([...new Set([entity.name, official])], res.data.link, sources), sources, res.model);
  return usage;
  }
}

export async function loadEntities(ids: string[]): Promise<Map<string, Entity>> {
  if (!ids.length) return new Map();
  const rows = await db.query.entities.findMany({ where: inArray(entities.id, ids) });
  return new Map(rows.map((r) => [r.id, r]));
}
