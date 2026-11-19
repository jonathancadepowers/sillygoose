import PgBoss from "pg-boss";
import { config, isProduction } from "../config.js";

// pg-boss keeps the job queue in Postgres (its own "pgboss" schema), so the
// web and worker dynos share one database and we avoid a Redis add-on.
// It opens its own connections, so it needs the same TLS setting as client.ts.
let boss: PgBoss | undefined;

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
  }
  return boss;
}

export const QUEUES = {
  analyze: "analyze",
} as const;

export type AnalyzeJob = { analysisId: string };

export async function enqueueAnalysis(analysisId: string): Promise<string | null> {
  const q = await getQueue();
  // singletonKey: one in-flight job per analysis, even if the user double-submits.
  return q.send(QUEUES.analyze, { analysisId } satisfies AnalyzeJob, { singletonKey: analysisId });
}
