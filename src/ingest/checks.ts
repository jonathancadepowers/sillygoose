import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, ingestChecks, sources, type CheckEvent } from "../db/schema.js";
import type { IngestResult } from "./run.js";

// The record of each look at the followed channels (src/ingest/run.ts), for /admin/checks.
// Kept for 14 days: older ones are dropped whenever a look is recorded or the page is read.
const KEEP_MS = 14 * 24 * 3600 * 1000;
const prune = () => db.delete(ingestChecks).where(lt(ingestChecks.startedAt, new Date(Date.now() - KEEP_MS)));

// One look, when it is over: what it found and did, or why it failed as a whole.
export async function recordCheck(trigger: "scheduled" | "manual", startedAt: Date, result: IngestResult | null, error?: string): Promise<void> {
  try {
    const counts = result ? { channels: result.channels, queued: result.queued, retried: result.retried, here: result.here, shorts: result.shorts, brief: result.brief ?? 0, held: result.held, failed: result.failed } : null;
    await db.insert(ingestChecks).values({ trigger, startedAt, finishedAt: new Date(), counts, events: result?.events ?? [], error: error?.slice(0, 500) ?? null });
    await prune();
  } catch (err) {
    // A record that cannot be written must not stop the looking itself.
    console.warn(`[ingest] the check could not be recorded: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Where a video the looks took stands now: its page here and its newest analysis.
export type VideoNow = { publicId: string; status: string; error: string | null };
export type Check = { id: string; trigger: string; startedAt: Date; finishedAt: Date; counts: IngestResult | null; events: CheckEvent[]; error: string | null };

export async function loadChecks(): Promise<{ checks: Check[]; videos: Map<string, VideoNow> }> {
  await prune();
  const rows = await db.select().from(ingestChecks).orderBy(desc(ingestChecks.startedAt));
  const ids = [...new Set(rows.flatMap((r) => r.events.map((e) => e.videoId).filter((v): v is string => !!v)))];
  const videos = new Map<string, VideoNow>();
  if (ids.length) {
    const found = await db
      .select({ videoId: sources.externalId, publicId: sources.publicId, status: analyses.status, error: analyses.error })
      .from(sources)
      .leftJoin(analyses, eq(analyses.sourceId, sources.id))
      .where(and(eq(sources.kind, "youtube"), inArray(sources.externalId, ids)))
      .orderBy(sources.externalId, desc(analyses.createdAt));
    for (const f of found) if (!videos.has(f.videoId)) videos.set(f.videoId, { publicId: f.publicId, status: f.status ?? "queued", error: f.error });
  }
  return { checks: rows.map((r) => ({ id: r.id, trigger: r.trigger, startedAt: r.startedAt, finishedAt: r.finishedAt, counts: r.counts ? { ...r.counts, events: r.events } : null, events: r.events, error: r.error })), videos };
}
void sql;
