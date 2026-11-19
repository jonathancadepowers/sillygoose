import { getQueue, QUEUES, type AnalyzeJob, type EnrichJob } from "../db/queue.js";
import { runAnalysis, PermanentFailure } from "../analysis/pipeline.js";
import { runEnrichment } from "../analysis/enrichment/run.js";

// The worker process. Each pipeline stage runs here, never in a web request.
async function main() {
  const boss = await getQueue();

  await boss.work<AnalyzeJob>(QUEUES.analyze, { batchSize: 1, pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) {
      console.log(`[worker] analyze ${job.data.analysisId} (job ${job.id})`);
      await swallowPermanent(() => runAnalysis(job.data.analysisId));
    }
  });

  await boss.work<EnrichJob>(QUEUES.enrich, { batchSize: 1, pollingIntervalSeconds: 2 }, async (jobs) => {
    for (const job of jobs) {
      console.log(`[worker] enrich ${job.data.analysisId} (job ${job.id})`);
      await swallowPermanent(() => runEnrichment(job.data.analysisId, { force: job.data.force }));
    }
  });

  console.log("[worker] ready");
}

// Mark the job done on a permanent failure so pg-boss does not retry a
// hopeless case; rethrow anything else so it retries with backoff.
async function swallowPermanent(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    if (err instanceof PermanentFailure) {
      console.warn(`[worker] permanent failure: ${err.message}`);
      return;
    }
    throw err;
  }
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
