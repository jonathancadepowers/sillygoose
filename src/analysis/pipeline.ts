import { checkEmbeddable } from "./youtube.js";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, sources, transcripts, type AnalysisStatus, type ItemSection } from "../db/schema.js";
import { getTranscriptProvider, TranscriptError } from "../providers/transcript/index.js";
import { getLlmProvider, LlmError } from "../providers/llm/index.js";
import { config } from "../config.js";
import { enqueueEnrichment } from "../db/queue.js";
import { Extraction, extractionJsonSchema, type ExtractedItem } from "./schema.js";
import { EXTRACTION_SYSTEM, extractionUserPrompt, formatTranscript } from "./prompts.js";

// The caption language to ask for. The analysis is written in English.
const TRANSCRIPT_LANG = "en";

// Thrown for failures that should not be retried (no captions, private video).
export class PermanentFailure extends Error {}

async function setStatus(analysisId: string, status: AnalysisStatus, extra: Partial<typeof analyses.$inferInsert> = {}) {
  await db.update(analyses).set({ status, ...extra }).where(eq(analyses.id, analysisId));
  console.log(`[pipeline] ${analysisId} -> ${status}`);
}

// Runs one analysis from queued to complete. Each stage is idempotent enough
// that a retry after a crash picks up cached work (transcript) rather than
// paying for it again.
export async function runAnalysis(analysisId: string): Promise<void> {
  const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
  if (!analysis) throw new PermanentFailure(`analysis ${analysisId} not found`);
  if (analysis.status === "complete") return;
  const source = await db.query.sources.findFirst({ where: eq(sources.id, analysis.sourceId) });
  if (!source) throw new PermanentFailure(`source ${analysis.sourceId} not found`);

  try {
    // Stage 1: transcript (cached per source)
    await setStatus(analysisId, "fetching_transcript", { startedAt: new Date(), error: null });
    const provider = getTranscriptProvider();

    if (!source.title) {
      const meta = await provider.fetchMetadata(source.externalId);
      await db
        .update(sources)
        .set({ title: meta.title, channelName: meta.channelName, durationSeconds: meta.durationSeconds, metadata: meta.raw ?? {}, embeddable: await checkEmbeddable(source.externalId), metadataCheckedAt: new Date(), updatedAt: new Date() })
        .where(eq(sources.id, source.id));
      source.title = meta.title;
      source.channelName = meta.channelName;
      source.durationSeconds = meta.durationSeconds;
    }
    if (source.durationSeconds && source.durationSeconds > config.MAX_VIDEO_SECONDS) {
      throw new PermanentFailure(`Video is ${Math.round(source.durationSeconds / 60)} minutes; the limit is ${config.MAX_VIDEO_SECONDS / 60}.`);
    }

    let transcript = await db.query.transcripts.findFirst({ where: eq(transcripts.sourceId, source.id) });
    if (!transcript) {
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
      transcript = row!;
    }

    // Stage 2: extraction
    await setStatus(analysisId, "extracting");
    const llm = getLlmProvider();
    const res = await llm.generateStructured({
      system: EXTRACTION_SYSTEM,
      user: extractionUserPrompt({ title: source.title, channel: source.channelName, transcript: formatTranscript(transcript.segments) }),
      schema: Extraction,
      jsonSchema: extractionJsonSchema,
    });

    const rows = [
      ...toRows(analysisId, "tool", res.data.tools),
      ...toRows(analysisId, "term", res.data.terms),
      ...toRows(analysisId, "argument", res.data.arguments),
      ...toRows(analysisId, "tip", res.data.tips),
    ];
    await db.transaction(async (tx) => {
      await tx.delete(analysisItems).where(eq(analysisItems.analysisId, analysisId));
      if (rows.length) await tx.insert(analysisItems).values(rows);
      await tx
        .update(analyses)
        .set({
          status: "complete",
          model: res.model,
          summary: res.data.summary,
          // Only names that really are in the summary can be made into links.
          summaryMentions: res.data.summary_mentions.filter((m) => m.text.trim() !== "" && res.data.summary.includes(m.text)),
          rawExtraction: res.data,
          usage: { ...res.usage },
          completedAt: new Date(),
          enrichmentStatus: "pending",
          enrichmentError: null,
        })
        .where(eq(analyses.id, analysisId));
    });
    console.log(`[pipeline] ${analysisId} -> complete (${rows.length} items, ${res.usage.totalTokens} tokens)`);

    // Pass 2 runs as its own job so the breakdown is readable right away.
    await enqueueEnrichment(analysisId);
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

function toRows(analysisId: string, section: ItemSection, items: ExtractedItem[]) {
  return items.map((it, i) => ({
    analysisId,
    section,
    position: i,
    name: it.name,
    timestampSeconds: it.timestamp_seconds,
    novice: it.novice,
    context: it.context,
  }));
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
