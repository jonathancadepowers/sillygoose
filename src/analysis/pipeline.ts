import { and, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { ZodType } from "zod";
import { fetchBasics } from "./youtube.js";
import { db } from "../db/client.js";
import { analyses, analysisItems, entities, sources, transcripts, type AnalysisMarks, type AnalysisParts, type AnalysisStatus, type ItemSection, type PartState } from "../db/schema.js";
import { modelNamesForSpelling, properModelName, isFrontier } from "../web/frontierModels.js";
import { getTranscriptProvider, TranscriptError } from "../providers/transcript/index.js";
import { getLlmProvider, LlmError, type LlmUsage } from "../providers/llm/index.js";
import { addUsage, spentBy } from "../providers/llm/pricing.js";
import { config } from "../config.js";
import { enqueueEnrichment } from "../db/queue.js";
import {
  ArgumentItem,
  claimsPartJsonSchema,
  SummaryPart,
  summaryPartJsonSchema,
  sweepPartJsonSchema,
  termsPartJsonSchema,
  TermItem,
  ToolItem,
  toolsPartJsonSchema,
  type ExtractedItem,
} from "./schema.js";
import { describeLinks } from "./links.js";
import { EXTRACTION_SYSTEM, extractionUserPrompt, formatTranscript, ONLY, secondsOfMarker, SWEEP_SYSTEM, sweepUserPrompt } from "./prompts.js";
import { ItemStream } from "./streamJson.js";
import { entityKey } from "./names.js";
import { tagAnalysis } from "./tags.js";
import { settleIdentities } from "./identity.js";
import { shortenLong } from "./shorten.js";
import { pickBestMoments } from "./best.js";
import { writeWatchIf } from "./watchIf.js";
import { tagPersonas } from "./personas.js";
import { findChapters, saveChapters } from "./chapters.js";
import { PIPELINE_VERSION } from "./version.js";

// From a video's details as the transcript provider gives them: its channel's id, and when it was published.
const channelIdOf = (raw: Record<string, unknown> | undefined): string | null => {
  const id = (raw?.channel as { id?: unknown } | undefined)?.id;
  return typeof id === "string" && id ? id : null;
};
const publishedOf = (raw: Record<string, unknown> | undefined): string | null => {
  const at = raw?.uploadDate;
  return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : null;
};

// Thrown for failures that should not be retried (no captions, private video).
export class PermanentFailure extends Error {}

// The caption language to ask for. The analysis is written in English.
const TRANSCRIPT_LANG = "en";

// Which section an item belongs to, by the key of the array the model put it in.
const SECTION_OF: Record<string, ItemSection> = { tools: "tool", terms: "term", arguments: "argument" };
const ITEM_SCHEMA: Record<ItemSection, ZodType<ExtractedItem>> = { tool: ToolItem, term: TermItem, argument: ArgumentItem };
const NO_USAGE: LlmUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, searchQueries: 0 };

async function setStatus(analysisId: string, status: AnalysisStatus, extra: Partial<typeof analyses.$inferInsert> = {}) {
  await db.update(analyses).set({ status, ...extra }).where(eq(analyses.id, analysisId));
  console.log(`[pipeline] ${analysisId} -> ${status}`);
}

// Runs one analysis from queued to complete, built so that a reader can be
// shown each piece the moment it exists:
//
//   1. The video's details and its transcript are fetched at the same time.
//   2. Four model calls then run side by side (the summary; tools; terms;
//      takes and tips), each at a low thinking setting so it starts writing
//      at once. Every item is saved as soon as the model finishes writing it.
//      The web check (pass 2) is started here too and follows the items in.
//   3. The analysis is marked complete. A slower, more careful call then
//      sweeps the transcript for anything the quick calls missed and adds it.
//   4. Every insight is given its three tags (see tags.ts).
//
// `parts` on the analysis records how far each piece has got; the page reads
// it to show progress. A retry after a crash starts the items again from
// nothing (the transcript is cached, so that is only model time).
// The tools the site knows best: those with a page of their own found for
// them, the most mentioned first. A spelling reference for the extraction.
export async function knownNames(most = 150): Promise<string[]> {
  const thing = sql<string>`coalesce(${entities.sameAs}, ${entities.id})`;
  const rows = await db
    .select({ id: thing, n: sql<number>`count(${analysisItems.id})::int` })
    .from(entities)
    .leftJoin(analysisItems, eq(analysisItems.entityId, entities.id))
    .where(and(eq(entities.kind, "tool"), isNotNull(entities.link)))
    .groupBy(thing)
    .orderBy(sql`count(${analysisItems.id}) desc`)
    .limit(most);
  if (!rows.length) return [];
  const named = await db.select({ name: entities.name }).from(entities).where(inArray(entities.id, rows.map((r) => r.id)));
  return named.map((r) => r.name);
}

export async function runAnalysis(analysisId: string): Promise<void> {
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
  if (!analysis) throw new PermanentFailure(`analysis ${analysisId} not found`);
  if (analysis.status === "complete") {
    // A run that died during the sweep: the analysis is whole without it.
    if (analysis.parts?.sweep === "working") await db.update(analyses).set({ parts: { ...analysis.parts, sweep: "failed" } }).where(eq(analyses.id, analysisId));
    return;
  }
  const source = await db.query.sources.findFirst({ where: eq(sources.id, analysis.sourceId) });
  if (!source) throw new PermanentFailure(`source ${analysis.sourceId} not found`);
  // When each stage is reached, in milliseconds after the analysis was asked
  // for (first time only). Saved with the progress, for playing the run back.
  const marks: AnalysisMarks = {};
  const mark = (name: keyof AnalysisMarks) => {
    marks[name] ??= Date.now() - analysis.createdAt.getTime();
  };

  try {
    await setStatus(analysisId, "fetching_transcript", {
      startedAt: new Date(),
      pipelineVersion: PIPELINE_VERSION,
      error: null,
      parts: {},
      marks: {},
      chapters: null,
      enrichmentStatus: "pending",
      enrichmentError: null,
      checkDone: 0,
      checkTotal: 0,
    });
    await db.delete(analysisItems).where(eq(analysisItems.analysisId, analysisId));
    const provider = getTranscriptProvider();

    // Stage 1: who and what the video is, and its transcript, all at once.
    // The title and channel come from YouTube's own quick lookup (well under
    // a second). The transcript provider's fuller details (exact length,
    // views, the channel's id) can take ten seconds for a video it has not
    // seen before, so nothing waits for them unless the quick lookup failed:
    // they are saved whenever they arrive, and the page picks them up.
    const basics = source.title
      ? Promise.resolve(true)
      : fetchBasics(source.externalId).then(async (found) => {
          const fresh: Partial<typeof sources.$inferInsert> = {};
          if (found.embeddable !== null) fresh.embeddable = found.embeddable;
          if (found.title) {
            fresh.title = found.title;
            fresh.channelName = found.channelName;
            if (found.channelUrl) fresh.metadata = { ...(source.metadata ?? {}), authorUrl: found.channelUrl };
            source.title = found.title;
            source.channelName = found.channelName;
          }
          if (Object.keys(fresh).length) await db.update(sources).set({ ...fresh, updatedAt: new Date() }).where(eq(sources.id, source.id));
          if (found.title) mark("title");
          return !!found.title;
        });
    const details =
      source.metadataCheckedAt && source.durationSeconds
        ? Promise.resolve()
        : // A moment's head start for the transcript: the provider takes only so many requests a second, and that one matters more.
          new Promise((r) => setTimeout(r, 1500)).then(() => provider.fetchMetadata(source.externalId)).then(async (meta) => {
            const current = await db.query.sources.findFirst({ where: eq(sources.id, source.id), columns: { metadata: true } });
            const authorUrl = current?.metadata?.authorUrl;
            await db
              .update(sources)
              .set({
                title: meta.title ?? source.title,
                channelName: meta.channelName ?? source.channelName,
                durationSeconds: meta.durationSeconds ?? source.durationSeconds,
                metadata: { ...(meta.raw ?? {}), ...(authorUrl ? { authorUrl } : {}) },
                // Its channel and its day of publishing, unless the channel's own feed has already said (the feed gives the hour too).
                channelId: sql`coalesce(${sources.channelId}, ${channelIdOf(meta.raw)})`,
                publishedAt: sql`coalesce(${sources.publishedAt}, ${publishedOf(meta.raw)}::timestamptz)`,
                metadataCheckedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(sources.id, source.id));
            source.title = meta.title ?? source.title;
            source.channelName = meta.channelName ?? source.channelName;
            if (meta.durationSeconds != null) source.durationSeconds = meta.durationSeconds;
          });
    // Not waited for, so a failure here must not go unheard.
    details.catch((err) => console.warn(`[pipeline] ${analysisId} details not fetched: ${err instanceof Error ? err.message : err}`));
    const reading = (async () => {
      const cached = await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, source.id) });
      if (cached) return cached;
      // Ask for English captions. A video can carry several caption tracks
      // (translations among them), and left to itself the provider may hand
      // back one that is not in the language being spoken. Where there is no
      // English track it falls back to the first one the video has.
      const fetched = await provider.fetchTranscript(source.externalId, { preferredLang: TRANSCRIPT_LANG });
      const [row] = await db
        .insert(transcripts)
        .values({
          sourceId: source.id,
          provider: fetched.provider,
          language: fetched.language,
          segments: fetched.segments,
          wordCount: fetched.segments.reduce((n, s) => n + s.text.split(/\s+/).length, 0),
        })
        .returning();
      return row!;
    })();
    // Wait for both, so that one failing never leaves the other unattended.
    const [basicsDone, readingDone] = await Promise.allSettled([basics, reading]);
    // Without a title from the quick lookup (a video that cannot be embedded,
    // say), wait for the fuller details after all; they also say why a video
    // cannot be found.
    if (basicsDone.status === "rejected" || !basicsDone.value) await details;
    if (readingDone.status === "rejected") throw readingDone.reason;
    const transcript = readingDone.value;
    // Until the exact length arrives, the end of the transcript stands in for it. A stored 0
    // (a live stream that had only just ended, before this was guarded) counts as not known:
    // the timestamps are checked against this length, and 0 put every one of them at 0:00.
    const last = transcript.segments[transcript.segments.length - 1];
    const spoken = last ? Math.ceil(last.start + last.duration) : 0;
    if (!source.durationSeconds && spoken > 0) {
      source.durationSeconds = spoken;
      await db
        .update(sources)
        .set({ durationSeconds: spoken })
        .where(and(eq(sources.id, source.id), or(isNull(sources.durationSeconds), lte(sources.durationSeconds, 0))));
    }
    if (source.durationSeconds && source.durationSeconds > config.MAX_VIDEO_SECONDS) {
      throw new PermanentFailure(`Video is ${Math.round(source.durationSeconds / 60)} minutes; the limit is ${config.MAX_VIDEO_SECONDS / 60}.`);
    }

    // Stage 2: extraction, in four calls at once.
    const parts: AnalysisParts = { summary: "working", tool: "working", term: "working", argument: "working" };
    // Progress is written by this job alone, one write after another, so a
    // slow write can never overwrite a newer one.
    let writing: Promise<unknown> = Promise.resolve();
    const saveParts = () => (writing = writing.then(() => db.update(analyses).set({ parts: { ...parts }, marks: { ...marks } }).where(eq(analyses.id, analysisId))).catch((err) => console.warn("[pipeline] progress not saved:", err)));
    const setPart = (name: keyof AnalysisParts, state: PartState) => {
      if (parts[name] === state) return;
      parts[name] = state;
      if (state === "done") mark(name);
      void saveParts();
    };
    mark("title");
    mark("extracting");
    await setStatus(analysisId, "extracting", { parts: { ...parts }, marks: { ...marks } });
    // The web check starts now and follows the items as they land.
    await enqueueEnrichment(analysisId);

    const llm = getLlmProvider();
    // Names are what the captions get wrong, so the extraction is handed
    // every spelling we can be sure of: the video's own description (its
    // fuller details are given a few seconds to arrive, no more), the big
    // labs' current models, and the tools this site has already found a
    // home page for.
    await Promise.race([details.catch(() => undefined), new Promise((r) => setTimeout(r, 6000))]);
    const described = (await db.query.sources.findFirst({ where: eq(sources.id, source.id), columns: { metadata: true } }))?.metadata?.description;
    // Its links written as where they lead: a maker's tracking link says nothing, the repository
    // or product page at the end of it names the thing (links.ts).
    const description = typeof described === "string" && described.trim() ? await describeLinks(described) : null;
    const user = extractionUserPrompt({
      title: source.title,
      channel: source.channelName,
      transcript: formatTranscript(transcript.segments),
      description,
      modelNames: modelNamesForSpelling(),
      knownNames: await knownNames(),
    });
    let usage: LlmUsage = NO_USAGE;
    const duration = source.durationSeconds ?? Infinity;
    // The chapters, beside the four calls below and never holding them up (chapters.ts): the
    // maker's own from the description, or else the model's. YouTube's chapters are written in the
    // description, so this one waits for the video's fuller details however long they take.
    const chaptering = (async () => {
      await details.catch(() => undefined);
      const now = await db.query.sources.findFirst({ where: eq(sources.id, source.id), columns: { metadata: true, durationSeconds: true } });
      const text = now?.metadata?.description;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const found = await findChapters({ llm, user, description: typeof text === "string" ? text : null, duration: now?.durationSeconds ?? source.durationSeconds ?? 0 });
          if (found.usage) usage = addUsage(usage, found.usage);
          await saveChapters(analysisId, found.chapters);
          console.log(`[pipeline] ${analysisId} chapters: ${found.chapters?.length ?? 0} (${found.from})`);
          return;
        } catch (err) {
          usage = addUsage(usage, spentBy(err));
          console.warn(`[pipeline] ${analysisId} chapters attempt ${attempt} failed: ${err instanceof Error ? err.message : err}`);
          if (err instanceof LlmError && !err.retryable) return;
        }
      }
    })();
    const position: Record<ItemSection, number> = { tool: 0, term: 0, argument: 0 };
    const known = new Set<string>(); // "section|name", so nothing is saved twice
    const saves: Promise<unknown>[] = [];
    // Save one item the moment the model has finished writing it.
    const keep = (section: ItemSection, raw: unknown): boolean => {
      const item = ITEM_SCHEMA[section].safeParse(raw);
      if (!item.success) return false;
      // An everyday thing from a story, and a tip that is the sponsor's pitch, are left out altogether.
      if (item.data.role === "aside" || (section === "argument" && item.data.role === "sponsor")) return false;
      // Made by a frontier lab, and one of its main line: a lab's transcriber or image model is a model like any other.
      const madeBy = section === "tool" && item.data.lab && item.data.lab !== "none" ? item.data.lab : null;
      const lab = madeBy && isFrontier(madeBy, item.data.name) ? madeBy : null;
      // A frontier lab's model goes by its name in frontierModels.ts, whatever the captions heard.
      const name = lab ? properModelName(lab, item.data.name.trim()) : item.data.name.trim();
      const mark = `${section}|${entityKey(name)}`;
      if (!name || known.has(mark)) return false;
      // A term that is really a product belongs to Tools, which has it already.
      if (section === "term" && known.has(`tool|${entityKey(name)}`)) return false;
      known.add(mark);
      saves.push(
        db
          .insert(analysisItems)
          .values({
            analysisId,
            section,
            position: position[section]++,
            name,
            // A marker that cannot be read goes to the start, not the end.
            timestampSeconds: secondsOfMarker(item.data.timestamp, duration) ?? 0,
            novice: item.data.novice,
            context: item.data.context,
            search: (item.data.search ?? "").replace(/["\u201c\u201d]/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || null,
            lab,
            role: item.data.role,
            company: section === "tool" ? !madeBy && item.data.kind === "company" : null,
            kind: section === "tool" ? (madeBy ? "model" : (item.data.kind ?? null)) : null,
            createdAt: new Date(),
          })
          .catch((err) => console.warn(`[pipeline] could not save ${section} "${name}":`, err)),
      );
      return true;
    };

    // One streamed call for one or two sections, tried twice.
    const extract = async (label: string, sections: ItemSection[], jsonSchema: Record<string, unknown>, only: string): Promise<boolean> => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const stream = new ItemStream((key, raw) => {
            const section = SECTION_OF[key];
            if (!section || !sections.includes(section)) return;
            // Sections come one after another: the first item of a later one means the earlier ones are finished.
            for (const earlier of sections.slice(0, sections.indexOf(section))) setPart(earlier, "done");
            keep(section, raw);
          });
          const res = await llm.streamJson({ system: EXTRACTION_SYSTEM, user: `${user}\n\n${only}`, jsonSchema, thinking: "low" }, (piece) => stream.push(piece));
          usage = addUsage(usage, res.usage);
          for (const s of sections) setPart(s, "done");
          return true;
        } catch (err) {
          usage = addUsage(usage, spentBy(err));
          console.warn(`[pipeline] ${analysisId} ${label} attempt ${attempt} failed: ${err instanceof Error ? err.message : err}`);
          // Start this call's sections again from nothing.
          await Promise.all(saves);
          await db.delete(analysisItems).where(and(eq(analysisItems.analysisId, analysisId), inArray(analysisItems.section, sections)));
          for (const s of sections) {
            position[s] = 0;
            for (const mark of [...known]) if (mark.startsWith(`${s}|`)) known.delete(mark);
          }
          if (err instanceof LlmError && !err.retryable) break;
        }
      }
      for (const s of sections) setPart(s, "failed");
      return false;
    };
    const summarize = async (): Promise<boolean> => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          // The summary is the first thing a reader looks for, and it is a
          // short answer: nearly all of its wait is the model getting started,
          // which now and then takes many seconds. So if no answer has come
          // after three seconds a second, identical request is sent, and
          // whichever answers first is used.
          // Each request that is answered is paid for, the slower of the two as well.
          const ask = () =>
            llm.generateStructured({ system: EXTRACTION_SYSTEM, user: `${user}\n\n${ONLY.summary}`, schema: SummaryPart, jsonSchema: summaryPartJsonSchema, thinking: "low" }).then(
              (r) => {
                usage = addUsage(usage, r.usage);
                return r;
              },
              (err) => {
                usage = addUsage(usage, spentBy(err));
                throw err;
              },
            );
          let answered = false;
          const first = ask();
          const backup = new Promise<Awaited<typeof first>>((resolve, reject) => {
            setTimeout(() => {
              if (!answered) ask().then(resolve, reject);
            }, 3000);
          });
          const res = await Promise.any([first, backup]).finally(() => (answered = true));
          first.catch(() => undefined);
          backup.catch(() => undefined);
          const summary = res.data.summary;
          await db
            .update(analyses)
            .set({
              summary,
              // Only names that really are in the summary can be made into links.
              summaryMentions: res.data.summary_mentions.filter((m) => m.text.trim() !== "" && summary.includes(m.text)),
            })
            .where(eq(analyses.id, analysisId));
          setPart("summary", "done");
          return true;
        } catch (err) {
          console.warn(`[pipeline] ${analysisId} summary attempt ${attempt} failed: ${err instanceof Error ? err.message : err}`);
          if (err instanceof LlmError && !err.retryable) break;
        }
      }
      setPart("summary", "failed");
      return false;
    };

    const [, gotTools, gotTerms, gotClaims] = await Promise.all([
      summarize(),
      extract("tools", ["tool"], toolsPartJsonSchema, ONLY.tools),
      extract("terms", ["term"], termsPartJsonSchema, ONLY.terms),
      extract("tips and takes", ["argument"], claimsPartJsonSchema, ONLY.claims),
    ]);
    await Promise.all(saves);
    if (!gotTools && !gotTerms && !gotClaims) throw new Error("The analysis model did not answer. Retrying.");

    // A term the tools call also found (it arrived after the term was saved).
    const mine = await db.query.analysisItems.findMany({ where: eq(analysisItems.analysisId, analysisId), columns: { id: true, section: true, name: true } });
    const toolKeys = new Set(mine.filter((i) => i.section === "tool").map((i) => entityKey(i.name)));
    const doubled = mine.filter((i) => i.section === "term" && toolKeys.has(entityKey(i.name))).map((i) => i.id);
    if (doubled.length) await db.delete(analysisItems).where(inArray(analysisItems.id, doubled));

    // Readable from here. The sweep below only adds to it.
    parts.sweep = "working";
    await writing;
    await setStatus(analysisId, "complete", { model: llm.model, usage: { ...usage }, completedAt: new Date(), parts: { ...parts }, marks: { ...marks } });
    console.log(`[pipeline] ${analysisId} quick pass: ${mine.length - doubled.length} items, ${usage.totalTokens} tokens`);

    // Stage 3: a slower, more careful look for anything the quick calls missed.
    try {
      const found = mine.filter((i) => !doubled.includes(i.id));
      let added = 0;
      const stream = new ItemStream((key, raw) => {
        const section = SECTION_OF[key];
        if (section && keep(section, raw)) added++;
      });
      const res = await llm.streamJson({ system: SWEEP_SYSTEM, user: sweepUserPrompt({ user, found }), jsonSchema: sweepPartJsonSchema }, (piece) => stream.push(piece));
      usage = addUsage(usage, res.usage);
      await Promise.all(saves);
      parts.sweep = "done";
      console.log(`[pipeline] ${analysisId} sweep added ${added} items`);
    } catch (err) {
      parts.sweep = "failed";
      console.warn(`[pipeline] ${analysisId} sweep failed: ${err instanceof Error ? err.message : err}`);
    }
    // Stage 4, two things at once. Identity: each insight is tied to the
    // thing it is about, and new things are compared with the known ones (so
    // that what a reader has hidden stays hidden under another name).
    const identity = settleIdentities(analysisId, llm).then(
      (r) => {
        usage = addUsage(usage, r.usage);
        console.log(`[pipeline] ${analysisId} identity: ${r.compared} new, ${r.asked} asked about, ${r.merged} same as a known one`);
      },
      (err) => console.warn(`[pipeline] ${analysisId} identity failed: ${err instanceof Error ? err.message : err}`),
    );
    // Any explanation too long for two lines of the page is rewritten shorter.
    const fitting = shortenLong(analysisId, llm).then(
      (r) => {
        usage = addUsage(usage, r.usage);
        if (r.long) console.log(`[pipeline] ${analysisId} explanations: ${r.long} too long, ${r.rewritten} rewritten, ${r.cut} cut`);
      },
      (err) => console.warn(`[pipeline] ${analysisId} shortening failed: ${err instanceof Error ? err.message : err}`),
    );
    // And three tags for every insight, from the site's one vocabulary.
    // The page shows the second look as still going until they are in.
    try {
      const t = await tagAnalysis(analysisId, llm, source.title);
      usage = addUsage(usage, t.usage);
      console.log(`[pipeline] ${analysisId} tags: ${t.tagged} tagged, ${t.reused} carried over, ${t.missed} missed`);
    } catch (err) {
      console.warn(`[pipeline] ${analysisId} tagging failed: ${err instanceof Error ? err.message : err}`);
    }
    await identity;
    await fitting;
    // Then the tl;dr box: the Best Three Moments, chosen from all of the above
    // (best.ts), and beside them the "Only watch this video if…" line (watchIf.ts)
    // and the personas the video is for (personas.ts). If any of them fails, the
    // analysis still completes and the box shows the rest.
    const video = { title: source.title, channel: source.channelName };
    const personas = tagPersonas(analysisId, llm, video).then(
      (p) => {
        usage = addUsage(usage, p.usage);
        console.log(`[pipeline] ${analysisId} personas: ${p.personas ? p.personas.join(", ") || "none" : "not chosen"}`);
      },
      (err) => console.warn(`[pipeline] ${analysisId} personas failed: ${err instanceof Error ? err.message : err}`),
    );
    const watchIf = writeWatchIf(analysisId, llm, video).then(
      (w) => {
        usage = addUsage(usage, w.usage);
        console.log(`[pipeline] ${analysisId} watch-if line: ${w.written ? "written" : "not written"}`);
      },
      (err) => console.warn(`[pipeline] ${analysisId} watch-if line failed: ${err instanceof Error ? err.message : err}`),
    );
    try {
      const b = await pickBestMoments(analysisId, llm, video);
      usage = addUsage(usage, b.usage);
      console.log(`[pipeline] ${analysisId} best three: ${b.kept ? "chosen" : "not chosen"}`);
    } catch (err) {
      console.warn(`[pipeline] ${analysisId} best three failed: ${err instanceof Error ? err.message : err}`);
    }
    await watchIf;
    await personas;
    mark("sweep");
    await chaptering;
    await writing;
    await db.update(analyses).set({ usage: { ...usage }, parts: { ...parts }, marks: { ...marks } }).where(eq(analyses.id, analysisId));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const permanent =
      err instanceof PermanentFailure ||
      (err instanceof TranscriptError && !err.retryable) ||
      (err instanceof LlmError && !err.retryable);
    await setStatus(analysisId, "failed", { error: userFacingError(err, message) });
    if (permanent) throw new PermanentFailure(message);
    throw err; // retryable: pg-boss will retry with backoff
  }
}

function userFacingError(err: unknown, fallback: string): string {
  if (err instanceof TranscriptError) {
    switch (err.reason) {
      case "no_transcript":
        return "This video has no captions, so there is no transcript to analyze.";
      case "not_found":
        return "That video could not be found. It may be private or deleted.";
      case "forbidden":
        return "That video needs a login (members-only or age-restricted), so it can't be analyzed.";
      case "rate_limited":
        return "The transcript service is rate-limiting us. Retrying.";
      default:
        return `Transcript service error: ${err.message}`;
    }
  }
  if (err instanceof LlmError) return `Analysis model error: ${err.message}`;
  return fallback;
}
