import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Heroku Postgres requires TLS with a certificate Node will not verify by
// default, so production relaxes verification the same way src/db/client.ts does.
const isProduction = process.env.NODE_ENV === "production";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
    ssl: isProduction ? { rejectUnauthorized: false } : undefined,
  },
});
