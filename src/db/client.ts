import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { config, isProduction } from "../config.js";
import * as schema from "./schema.js";

// Heroku Postgres requires TLS but presents a certificate the Node client
// will not verify by default, hence rejectUnauthorized: false in production.
export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: false } : undefined,
});

export const db = drizzle(pool, { schema });
export type Db = typeof db;
