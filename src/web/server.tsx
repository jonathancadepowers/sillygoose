import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { logger } from "hono/logger";
import { desc, eq, sql } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { analyses, sources } from "../db/schema.js";
import { Home } from "./pages/Home.js";
import { DevHome } from "./pages/dev/DevHome.js";
import { DevAnalysis } from "./pages/dev/DevAnalysis.js";
import { health } from "./routes/health.js";
import { analysesApi, loadAnalysisPage } from "./routes/analyses.js";

const app = new Hono();

app.use(logger());
app.use("/assets/*", serveStatic({ root: "./public" }));
app.route("/", health);
app.route("/", analysesApi);

app.get("/", async (c) => {
  let dbStatus = "ok";
  try {
    await db.execute(sql`select 1`);
  } catch {
    dbStatus = "unreachable";
  }
  return c.html(<Home dbStatus={dbStatus} />);
});

// Throwaway dev console. Replace with the real UI later.
app.get("/dev", async (c) => {
  const rows = await db
    .select({ analysis: analyses, source: sources })
    .from(analyses)
    .innerJoin(sources, eq(sources.id, analyses.sourceId))
    .orderBy(desc(analyses.createdAt))
    .limit(25);
  return c.html(<DevHome recent={rows} model={config.GEMINI_MODEL} />);
});

app.get("/dev/a/:id", async (c) => {
  const data = await loadAnalysisPage(c.req.param("id"));
  if (!data) return c.text("Not found", 404);
  return c.html(<DevAnalysis {...data} />);
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`[web] listening on http://localhost:${info.port}`);
});
