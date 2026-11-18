import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { logger } from "hono/logger";
import { sql } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { Home } from "./pages/Home.js";
import { health } from "./routes/health.js";

const app = new Hono();

app.use(logger());
app.use("/assets/*", serveStatic({ root: "./public" }));
app.route("/", health);

app.get("/", async (c) => {
  let dbStatus = "ok";
  try {
    await db.execute(sql`select 1`);
  } catch {
    dbStatus = "unreachable";
  }
  return c.html(<Home dbStatus={dbStatus} />);
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`[web] listening on http://localhost:${info.port}`);
});
