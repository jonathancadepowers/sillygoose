import { getQueue, QUEUES, type AnalyzeJob, type EnrichJob } from "../db/queue.js";
import { runAnalysis, PermanentFailure } from "../analysis/pipeline.js";
import { runEnrichment } from "../analysis/enrichment/run.js";
import { config } from "../config.js";

// The worker process. Each pipeline stage runs here, never in a web request.
async function main() {
  const boss = await getQueue();

  // Each registration takes one job at a time, so several of them let
  // several videos be worked on at once: one visitor never waits for another's
  // video to finish. Short polling keeps the wait to start under a second.
  for (let n = 0; n < config.WORKER_CONCURRENCY; n++) {
    await boss.work<AnalyzeJob>(QUEUES.analyze, { batchSize: 1, pollingIntervalSeconds: 0.5 }, async (jobs) => {
      for (const job of jobs) {
        console.log(`[worker] analyze ${job.data.analysisId} (job ${job.id})`);
        await swallowPermanent(() => runAnalysis(job.data.analysisId));
      }
    });

    await boss.work<EnrichJob>(QUEUES.enrich, { batchSize: 1, pollingIntervalSeconds: 0.5 }, async (jobs) => {
      for (const job of jobs) {
        console.log(`[worker] enrich ${job.data.analysisId} (job ${job.id})`);
        await swallowPermanent(() => runEnrichment(job.data.analysisId, { force: job.data.force }));
      }
    });
  }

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
