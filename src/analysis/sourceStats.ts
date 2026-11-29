import { and, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "../db/client.js";
import { sources } from "../db/schema.js";
import { getTranscriptProvider } from "../providers/transcript/index.js";
import { checkEmbeddable } from "./youtube.js";

// How old a source's public figures (views, likes) and its embedding
// permission may get before a page view has them looked up again.
const STALE_AFTER_MS = 60 * 60 * 1000;

type SourceRow = Pick<typeof sources.$inferSelect, "id" | "kind" | "externalId" | "metadataCheckedAt">;

// Refresh a source's stored metadata, and whether it may be embedded, when
// they are stale. No model is involved: these are the same plain lookups the
// pipeline makes when a source is first analysed.
//
// Call it from a page view without awaiting it. That view shows the figures
// already stored, so it never waits on an outside service; the next view
// shows the refreshed ones. The claim below lets one caller through per
// hour however many views arrive at once, and a lookup that fails is not
// tried again until the next hour.
export async function refreshSourceStats(source: SourceRow): Promise<void> {
  if (source.kind !== "youtube") return;
  const cutoff = new Date(Date.now() - STALE_AFTER_MS);
  if (source.metadataCheckedAt && source.metadataCheckedAt > cutoff) return;
  try {
    const claimed = await db
      .update(sources)
      .set({ metadataCheckedAt: new Date() })
      .where(and(eq(sources.id, source.id), or(isNull(sources.metadataCheckedAt), lt(sources.metadataCheckedAt, cutoff))))
      .returning({ id: sources.id });
    if (claimed.length === 0) return; // another view got there first
    // The two lookups are independent: keep whichever succeeds.
    const [meta, embeddable] = await Promise.all([
      getTranscriptProvider()
        .fetchMetadata(source.externalId)
        .catch((err: unknown) => {
          console.error(`[stats] metadata lookup failed for source ${source.id}:`, err instanceof Error ? err.message : err);
          return null;
        }),
      checkEmbeddable(source.externalId),
    ]);
    const fresh: Partial<typeof sources.$inferInsert> = {};
    if (meta?.raw) fresh.metadata = meta.raw;
    // The length too: a live stream's is only known some time after it ends.
    if (meta?.durationSeconds) fresh.durationSeconds = meta.durationSeconds;
    if (embeddable !== null) fresh.embeddable = embeddable;
    if (Object.keys(fresh).length > 0) await db.update(sources).set({ ...fresh, updatedAt: new Date() }).where(eq(sources.id, source.id));
  } catch (err) {
    console.error(`[stats] could not refresh source ${source.id}:`, err instanceof Error ? err.message : err);
  }
}
