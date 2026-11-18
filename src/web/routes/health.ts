import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { db } from "../../db/client.js";

export const health = new Hono();

health.get("/health", async (c) => {
  try {
    await db.execute(sql`select 1`);
    return c.json({ status: "ok", db: "ok" });
  } catch (err) {
    console.error("[health]", err);
    return c.json({ status: "degraded", db: "unreachable" }, 503);
  }
});
