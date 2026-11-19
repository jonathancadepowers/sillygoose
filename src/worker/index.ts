import { getQueue, QUEUES, type AnalyzeJob } from "../db/queue.js";
import { runAnalysis, PermanentFailure } from "../analysis/pipeline.js";

// The worker process. Each pipeline stage runs here, never in a web request.
async function main() {
  const boss = await getQueue();

  await boss.work<AnalyzeJob>(QUEUES.analyze, { batchSize: 1, pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) {
      console.log(`[worker] analyze ${job.data.analysisId} (job ${job.id})`);
      try {
        await runAnalysis(job.data.analysisId);
      } catch (err) {
        if (err instanceof PermanentFailure) {
          // Mark the job done so pg-boss does not retry a hopeless case.
          console.warn(`[worker] permanent failure: ${err.message}`);
          return;
        }
        throw err;
      }
    }
  });

  console.log("[worker] ready");
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
