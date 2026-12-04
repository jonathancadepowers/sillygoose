import { getQueue, QUEUES, type AnalyzeJob, type EditionJob, type EnrichJob } from "../db/queue.js";
import { runAnalysis, PermanentFailure } from "../analysis/pipeline.js";
import { runEnrichment } from "../analysis/enrichment/run.js";
import { config, isProduction } from "../config.js";
import { ingestNewest } from "../ingest/run.js";
import { recordCheck } from "../ingest/checks.js";
import { runEditionJob } from "./edition-job.js";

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

  // A draft of Field Notes started from /admin/drafts: one at a time, and only ever the once (the queue
  // does not try it again; run the button again to).
  await boss.work<EditionJob>(QUEUES.edition, { batchSize: 1, pollingIntervalSeconds: 2 }, async (jobs) => {
    for (const job of jobs) {
      console.log(`[worker] edition ${job.data.jobId} (job ${job.id})`);
      await runEditionJob(job.data.jobId);
    }
  });

  console.log("[worker] ready");

  // The followed channels: a look for new videos soon after starting, and
  // then at a steady pace. One look at a time; a failed one waits for the next.
  const hours = config.INGEST_EVERY_HOURS ?? (isProduction ? 3 : 0);
  if (hours > 0) {
    let looking = false;
    const look = async () => {
      if (looking) return;
      looking = true;
      const startedAt = new Date();
      try {
        const r = await ingestNewest({ most: config.INGEST_MOST, quiet: true });
        console.log(`[ingest] looked at ${r.channels} channels: ${r.queued} new videos queued, ${r.retried} tried again, ${r.brief ?? 0} under two minutes passed over, ${r.held} held, ${r.failed} channels failed`);
        await recordCheck("scheduled", startedAt, r);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[ingest] the look failed: ${message}`);
        await recordCheck("scheduled", startedAt, null, message);
      } finally {
        looking = false;
      }
    };
    setTimeout(() => void look(), 2 * 60_000);
    setInterval(() => void look(), hours * 3600_000);
    console.log(`[worker] following ${hours === 1 ? "every hour" : `every ${hours} hours`}`);
  }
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
