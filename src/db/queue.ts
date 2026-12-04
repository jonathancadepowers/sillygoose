import PgBoss from "pg-boss";
import { config, isProduction } from "../config.js";

// pg-boss keeps the job queue in Postgres (its own "pgboss" schema), so the
// web and worker dynos share one database and we avoid a Redis add-on.
// It opens its own connections, so it needs the same TLS setting as client.ts.
let boss: PgBoss | undefined;

export const QUEUES = {
  analyze: "analyze", // pass 1: transcript + extraction
  enrich: "enrich", // pass 2: web-grounded links
  edition: "edition", // a draft of Field Notes, started from /admin/drafts
} as const;

export async function getQueue(): Promise<PgBoss> {
  if (!boss) {
    boss = new PgBoss({
      connectionString: config.DATABASE_URL,
      ssl: isProduction ? { rejectUnauthorized: false } : undefined,
    });
    boss.on("error", (err) => console.error("[queue]", err));
    await boss.start();
    await boss.createQueue(QUEUES.analyze, {
      name: QUEUES.analyze,
      retryLimit: 3,
      retryDelay: 30, // seconds
      retryBackoff: true,
      expireInSeconds: 20 * 60,
      retentionMinutes: 7 * 24 * 60,
    });
    await boss.createQueue(QUEUES.enrich, {
      name: QUEUES.enrich,
      retryLimit: 3,
      retryDelay: 60,
      retryBackoff: true,
      expireInSeconds: 60 * 60, // many grounded calls per analysis
      retentionMinutes: 7 * 24 * 60,
    });
    // Never tried again by itself: each attempt costs money. An hour is the longest one may take.
    await boss.createQueue(QUEUES.edition, {
      name: QUEUES.edition,
      retryLimit: 0,
      expireInSeconds: 70 * 60,
      retentionMinutes: 7 * 24 * 60,
    });
  }
  return boss;
}

export type AnalyzeJob = { analysisId: string };
export type EnrichJob = { analysisId: string; force?: boolean };
export type EditionJob = { jobId: string };

export async function enqueueAnalysis(analysisId: string): Promise<string | null> {
  const q = await getQueue();
  // singletonKey: one in-flight job per analysis, even if the user double-submits.
  return q.send(QUEUES.analyze, { analysisId } satisfies AnalyzeJob, { singletonKey: analysisId });
}

export async function enqueueEnrichment(analysisId: string, force = false): Promise<string | null> {
  const q = await getQueue();
  return q.send(QUEUES.enrich, { analysisId, force } satisfies EnrichJob, { singletonKey: analysisId });
}
