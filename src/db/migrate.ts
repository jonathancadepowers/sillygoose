import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./client.js";

// Applies the SQL files in ./drizzle using the same connection settings as the
// app. Heroku runs this as the release command; locally it's `npm run db:migrate`.
async function main() {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] up to date");
  await pool.end();
}

main().catch((err) => {
  console.error("[migrate] failed", err);
  process.exit(1);
});
