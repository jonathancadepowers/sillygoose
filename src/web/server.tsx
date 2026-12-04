import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { logger } from "hono/logger";
import { config, isProduction } from "../config.js";
import { DEV_GATED_PATHS, makeDevGate } from "./devGate.js";
import { HomePage } from "./pages/site/HomePage.js";
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { latestPublished } from "./editions.js";
import { AnalysisPage, NotFoundPage } from "./pages/site/AnalysisPage.js";
import { health } from "./routes/health.js";
import { analysesApi, loadLibrary, loadPublicAnalysis } from "./routes/analyses.js";
import { LibraryPage } from "./pages/site/LibraryPage.js";
import { thumbnail } from "./thumbs.js";
import { loadFollowed, videoCounts } from "../ingest/followed.js";
import { TrendPage, TrendsPage } from "./pages/site/TrendsPage.js";
import { boardFor, comesUpWith, ofKind, rangeOf, saidAbout } from "./trends.js";
import { defaultThings, hiddenLists } from "./admin.js";
import { hiddenThings } from "./notebook.js";
import { PrivacyPage } from "./pages/site/PrivacyPage.js";
import { refreshSourceStats } from "../analysis/sourceStats.js";
import { loadChatPrompt } from "./chatPrompt.js";
import { makeCloudflareOnly } from "./cloudflare.js";
import { makeCanonical } from "./canonical.js";
import { liveUpdate } from "./live.js";
import { parseReplay } from "./replay.js";
import { authRoutes, viewerFrom } from "./routes/auth.js";
import { notebookRoutes } from "./routes/notebook.js";
import { reportRoutes } from "./routes/report.js";
import { shareRoutes } from "./routes/shares.js";
import { adminRoutes } from "./routes/admin.js";
import { shuffleRoutes } from "./routes/shuffle.js";
import { profileRoutes } from "./routes/profile.js";
import { marksOn, recordView } from "./notebook.js";
import { makePlayerReports } from "./playerReport.js";

const app = new Hono();

app.use(logger());
// In production the site is served only through Cloudflare, where its bot
// protection lives. Anything that reaches the app another way (its Heroku
// address, say) is sent to the real address or refused.
app.use(makeCloudflareOnly({ enforce: isProduction && config.REQUIRE_CLOUDFLARE, home: config.PUBLIC_ORIGIN.replace(/\/$/, "") }));
// One address for the site, https and without "www." (see canonical.ts).
app.use(makeCanonical({ enforce: isProduction, home: config.PUBLIC_ORIGIN }));
// No other site may show these pages in a frame, except a share's embed card
// (routes/shares.tsx), which sets its own rule.
app.use("*", async (c, next) => {
  await next();
  if (!/^\/s\/[a-z0-9]+\/embed$/.test(c.req.path)) {
    c.header("X-Frame-Options", "SAMEORIGIN");
    if (!c.res.headers.has("Content-Security-Policy")) c.header("Content-Security-Policy", "frame-ancestors 'self'");
  }
});
// Every page goes out with a doctype, so browsers render it in standards
// mode rather than quirks mode (the JSX pages begin at <html>).
app.use("*", async (c, next) => {
  await next();
  if (!(c.res.headers.get("Content-Type") ?? "").startsWith("text/html")) return;
  const body = await c.res.clone().text();
  if (!/^\s*<html/i.test(body)) return;
  const headers = new Headers(c.res.headers);
  headers.delete("Content-Length");
  c.res = new Response(`<!doctype html>${body}`, { status: c.res.status, headers });
});
app.use("/assets/*", serveStatic({ root: "./public" }));
app.use("/img/*", serveStatic({ root: "./public" })); // hand-placed images; Vite empties /assets on build
// The dev-only endpoints: open in development, closed in production unless
// DEV_CONSOLE_PASSWORD is set (see devGate.ts). Sending a link is public.
const devGate = makeDevGate({ production: isProduction, password: config.DEV_CONSOLE_PASSWORD });
for (const path of DEV_GATED_PATHS) app.use(path, devGate);

app.route("/", health);
app.route("/", analysesApi);
app.route("/", authRoutes);
app.route("/", notebookRoutes);
app.route("/", shuffleRoutes);
app.route("/", profileRoutes);
app.route("/", adminRoutes);
app.route("/", reportRoutes);
app.route("/", shareRoutes);
app.route("/", makePlayerReports({ production: isProduction, publicOrigin: config.PUBLIC_ORIGIN }));

// The site has three pages: the homepage, an analysis page, and the library
// of every video analysed so far (reached from the navbar's menu bars).
// The homepage's figures: the channels followed, the latest report's videos
// and channels, and how many videos the Library has.
app.get("/", async (c) => {
  const report = await latestPublished(); // the one "Read the latest report" opens (/report): never a draft
  const [followed, counts] = await Promise.all([loadFollowed(), videoCounts()]);
  // The newest video analyzed from a channel we follow (not one a visitor pasted), for the card under the hero.
  const [latest] = ((await db.execute(sql`
    select s.public_id, s.external_id, s.title, s.channel_name, c.handle, a.completed_at
    from analyses a
    join sources s on s.id = a.source_id
    join channels c on c.youtube_id = s.channel_id and c.active
    where a.status = 'complete' and s.kind = 'youtube' and a.completed_at is not null
    order by a.completed_at desc
    limit 1`)).rows ?? []) as { public_id: string; external_id: string; title: string | null; channel_name: string | null; handle: string; completed_at: string | Date }[];
  const [{ n } = { n: 0 }] = ((await db.execute(sql`select count(distinct source_id)::int as n from analyses where status = 'complete'`)).rows ?? []) as { n: number }[];
  return c.html(
    <HomePage
      viewer={await viewerFrom(c)}
      channels={followed.length}
      followed={followed.map((f) => ({ id: f.id, name: f.name, handle: f.handle, videos: counts.get(f.id) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))}
      report={report ? { videos: report.corpus.length, channels: report.channels.length } : null}
      library={Number(n)}
      latest={latest ? { publicId: latest.public_id, youtubeId: latest.external_id, title: latest.title ?? "A new video", channel: latest.channel_name, handle: latest.handle.replace(/^@/, ""), at: new Date(latest.completed_at) } : null}
    />,
  );
});
app.get("/privacy", async (c) => c.html(<PrivacyPage viewer={await viewerFrom(c)} />));
// There was once a page of the followed channels here. Each issue of the report lists its own sources now.
app.get("/channels", (c) => c.redirect("/report#sources", 301));
app.get("/library", async (c) => c.html(<LibraryPage rows={await loadLibrary(400)} channels={await loadFollowed()} viewer={await viewerFrom(c)} />));
// A video's thumbnail, passed on from YouTube (thumbs.ts). Ending in .jpg, so Cloudflare keeps a copy too.
app.get("/thumb/:file", async (c) => (await thumbnail(c.req.param("file").replace(/\.jpg$/, ""))) ?? c.body(null, 404));
// Trends: what all the analysed videos, taken together, talk about (trends.ts).
app.get("/trends", async (c) => {
  const viewer = await viewerFrom(c);
  // What is hidden for everyone, and, signed in, what this person has hidden too.
  const hidden = new Set([...(await defaultThings()), ...(viewer ? await hiddenThings(viewer.id) : [])]);
  if (viewer) c.header("Cache-Control", "private, no-store");
  const range = rangeOf(c.req.query("range"));
  const board = await boardFor(hidden, range);
  // The most talked-about tool in the range, with how it came up.
  const top = ofKind(board, "tools")[0];
  const spotlight = top ? { thing: top, said: (await saidAbout(top.things, range, 60)).sort((a, b) => Number(b.key) - Number(a.key) || b.at.getTime() - a.at.getTime()) } : null;
  return c.html(<TrendsPage board={board} spotlight={spotlight} viewer={viewer} hiddenLists={await hiddenLists(viewer?.id ?? null)} />);
});
// One thing on the Trends board, over the same range: what every video said about it, and what comes
// up with it. A thing not talked about in the range is shown over all time instead; one that is
// hidden (by everyone or by this person), or that no video is about, has no page.
app.get("/trends/:id", async (c) => {
  const viewer = await viewerFrom(c);
  const hidden = new Set([...(await defaultThings()), ...(viewer ? await hiddenThings(viewer.id) : [])]);
  if (viewer) c.header("Cache-Control", "private, no-store");
  const asked = rangeOf(c.req.query("range"));
  let board = await boardFor(hidden, asked);
  let thing = board.things.find((t) => t.id === c.req.param("id"));
  if (!thing && asked.days != null) {
    board = await boardFor(hidden, rangeOf("all"));
    thing = board.things.find((t) => t.id === c.req.param("id"));
  }
  if (!thing) return c.html(<NotFoundPage viewer={viewer} />, 404);
  return c.html(<TrendPage thing={thing} board={board} asked={asked} said={await saidAbout(thing.things, board.range)} withs={await comesUpWith(thing, board)} viewer={viewer} />);
});
// The Frontier Models page is gone: old links go to Trends, where the model race is.
app.get("/models", (c) => c.redirect("/trends", 301));

// The real analysis page, being built in parts. Addressed by the source's
// short public ID, e.g. /a/k3f9x2qm.
app.get("/a/:id", async (c) => {
  // "?replay" plays a finished analysis back from the start (see replay.ts).
  const viewer = await viewerFrom(c);
  const data = await loadPublicAnalysis(c.req.param("id"), parseReplay(c.req.query(), "page"), viewer?.id ?? null, !viewer);
  if (!data) return c.html(<NotFoundPage viewer={viewer} />, 404);
  // Views and likes drift. Refresh them in the background when they are over
  // an hour old; this response does not wait for it.
  void refreshSourceStats(data.source);
  // Signed in: the video goes into their Notebook, and each insight shows
  // whether they have pinned it.
  if (viewer) void recordView(viewer.id, data.source.id).catch((err) => console.warn("[notebook] view not recorded:", err));
  const marks = viewer ? await marksOn(viewer.id, [...data.moments, ...data.hiddenItems].map((m) => m.id), data.source.id) : null;
  return c.html(<AnalysisPage {...data} viewer={viewer} marks={marks} />);
});

// What has changed on that page since the browser last looked: asked for
// about once a second while the analysis is still being made (see live.tsx).
app.get("/a/:id/live", async (c) => {
  const update = await liveUpdate(c.req.param("id"), c.req.query(), (await viewerFrom(c))?.id ?? null);
  return update ? c.json(update) : c.json({ error: "not found" }, 404);
});

// The prompt for talking about that video with an AI assistant, as plain
// text. The page asks for it when its "AI prompt" chip is pressed: it carries
// the whole transcript, so it is not sent with every page view.
app.get("/a/:id/prompt", async (c) => {
  // "?item" asks for the prompt about one insight ("Ask My AI" on its row).
  const prompt = await loadChatPrompt(c.req.param("id"), c.req.query("item") ?? null, c.req.query("fit") === "link");
  return prompt == null ? c.text("not found", 404) : c.text(prompt);
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`[web] listening on http://localhost:${info.port}`);
});
