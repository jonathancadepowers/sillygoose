import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { logger } from "hono/logger";
import { desc, eq, sql } from "drizzle-orm";
import { config, isProduction } from "../config.js";
import { DEV_GATED_PATHS, makeDevGate } from "./devGate.js";
import { db } from "../db/client.js";
import { analyses, sources } from "../db/schema.js";
import { Home } from "./pages/Home.js";
import { AnalysisPage, NotFoundPage } from "./pages/site/AnalysisPage.js";
import { DevHome } from "./pages/dev/DevHome.js";
import { TimelineLab } from "./pages/dev/TimelineLab.js";
import { DevAnalysis } from "./pages/dev/DevAnalysis.js";
import { health } from "./routes/health.js";
import { analysesApi, loadAnalysisPage, loadPublicAnalysis } from "./routes/analyses.js";

const app = new Hono();

app.use(logger());
app.use("/assets/*", serveStatic({ root: "./public" }));
app.use("/img/*", serveStatic({ root: "./public" })); // hand-placed images; Vite empties /assets on build
// The dev console and anything that starts paid work: open in development,
// closed in production unless DEV_CONSOLE_PASSWORD is set (see devGate.ts).
const devGate = makeDevGate({ production: isProduction, password: config.DEV_CONSOLE_PASSWORD });
for (const path of DEV_GATED_PATHS) app.use(path, devGate);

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

// The real analysis page, being built in parts. Addressed by the source's
// short public ID, e.g. /a/k3f9x2qm.
app.get("/a/:id", async (c) => {
  const data = await loadPublicAnalysis(c.req.param("id"));
  if (!data) return c.html(<NotFoundPage />, 404);
  return c.html(<AnalysisPage source={data.source} analysis={data.analysis} counts={data.counts} moments={data.moments} />);
});

// Dev only: the timeline component drawn with synthetic stress data.
app.get("/dev/timeline", (c) => c.html(<TimelineLab />));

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
