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
  }
  return boss;
}

export const QUEUES = {
  hello: "hello",
} as const;
