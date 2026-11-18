import { getQueue, QUEUES } from "../db/queue.js";

// The worker process. Analysis pipeline stages will register here as pg-boss
// job handlers. For now it only proves the queue round-trips through Postgres.
async function main() {
  const boss = await getQueue();
  await boss.createQueue(QUEUES.hello);

  await boss.work(QUEUES.hello, async (jobs) => {
    for (const job of jobs) {
      console.log(`[worker] hello job ${job.id}`, job.data);
    }
  });

  await boss.send(QUEUES.hello, { greeting: "hello, world" });
  console.log("[worker] ready");
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
