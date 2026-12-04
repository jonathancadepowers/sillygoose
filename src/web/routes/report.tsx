import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { editionBySlug, latestPublished, visibleTo, type Edition } from "../editions.js";
import { addNote, addTurn, notesOf, removeNote, waiting } from "../editionNotes.js";
import { readAnswers, reviewOf, saveReview } from "../editionReview.js";
import { channelIdsByName } from "../../ingest/followed.js";
import { ReportPage } from "../pages/site/ReportPage.js";
import { NotFoundPage } from "../pages/site/AnalysisPage.js";
import { viewerFrom } from "./auth.js";

// The report: where AI was focused over a window (editions.ts), and the
// editor's notes on it (editionNotes.ts).
//
//   GET  /report                          the newest published edition
//   GET  /report/<slug>                   one edition (a draft for an administrator alone)
//   GET  /report/<slug>/notes.json        its notes as they stand now, for the page to keep up with
//   POST /report/<slug>/notes             a new note: {"where", "quote", "text"}
//   POST /report/<slug>/notes/<id>/turns  the editor says more: {"text"}
//   POST /report/<slug>/notes/<id>/remove takes a note off
//   POST /report/<slug>/review            the editor's answers to the questions at the foot of the report
//
// Only an administrator (the editor) may write. The model's answers do not
// come through here: they are written from a Claude Code session
// (src/worker/note-reply.ts).

export const reportRoutes = new Hono();

// The edition at an address, if this viewer may see it: a draft (not yet published) is for an
// administrator alone, and to anyone else it does not exist.
const seen = async (slug: string, admin: boolean): Promise<Edition | null> => {
  const edition = await editionBySlug(slug);
  return edition && visibleTo(edition, admin) ? edition : null;
};

reportRoutes.get("/report", async (c) => {
  const latest = await latestPublished();
  return latest ? c.redirect(`/report/${latest.slug}`) : c.notFound();
});

reportRoutes.get("/report/:slug", async (c) => {
  const viewer = await viewerFrom(c);
  // The notes can change from one minute to the next, and a draft may be published or deleted at
  // any moment, so the page is not kept by anything in between.
  c.header("Cache-Control", "private, no-store");
  const edition = await seen(c.req.param("slug"), viewer?.admin === true);
  if (!edition) return c.html(<NotFoundPage viewer={viewer} />, 404);
  return c.html(<ReportPage edition={{ ...edition, notes: await notesOf(edition) }} review={await reviewOf(edition.slug)} channels={await channelIdsByName()} viewer={viewer} />);
});

reportRoutes.get("/report/:slug/notes.json", async (c) => {
  const editor = (await viewerFrom(c))?.admin === true;
  const edition = await seen(c.req.param("slug"), editor);
  if (!edition) return c.json({ error: "Not found." }, 404);
  c.header("Cache-Control", "private, no-store");
  const notes = await notesOf(edition);
  const review = await reviewOf(edition.slug);
  return c.json({
    // The editor's review of the edition, and whether it still waits for the model's reply.
    review: review ? { waiting: !review.reply, answers: review.answers, reply: review.reply, ...(editor && review.fixes.length ? { fixes: review.fixes } : {}) } : null,
    notes: notes.map((n) => ({
      id: n.id,
      where: n.where,
      quote: n.quote,
      waiting: waiting(n),
      // What was put right in the editor's typing is the editor's to see, not the reader's.
      turns: n.turns.map((t) => ({ who: t.who, text: t.text, ...(editor && t.fixes?.length ? { fixes: t.fixes } : {}) })),
    })),
  });
});

// Sent only by the site's own script: JSON, from this site, by the editor.
const editor = async (c: Context) => {
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return { refusal: c.json({ error: "Not understood." }, 400) };
  const home = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin;
  const from = c.req.header("origin");
  if (from && from !== home) return { refusal: c.json({ error: "That request did not come from this site." }, 403) };
  const viewer = await viewerFrom(c);
  if (!viewer?.admin) return { refusal: c.json({ error: "Not found." }, 404) };
  const edition = await editionBySlug(c.req.param("slug") ?? "");
  if (!edition) return { refusal: c.json({ error: "Not found." }, 404) };
  return { edition };
};
const MOST = 4000; // characters in one turn
const said = (v: unknown): string | null => (typeof v === "string" && v.trim().length > 0 && v.length <= MOST ? v.trim() : null);

reportRoutes.post("/report/:slug/notes", async (c) => {
  const { edition, refusal } = await editor(c);
  if (!edition) return refusal;
  const body = (await c.req.json().catch(() => null)) as { where?: unknown; quote?: unknown; text?: unknown } | null;
  const text = said(body?.text);
  if (typeof body?.where !== "string" || typeof body.quote !== "string" || body.quote.length < 2 || body.quote.length > 600 || !text) return c.json({ error: "Say what you think of it first." }, 400);
  const made = await addNote(edition, body.where, body.quote, text);
  return "error" in made ? c.json(made, 400) : c.json(made);
});

// The editor's review of the edition: {"answers": [{"rating"?, "text"}, ...]}, one for each question in order.
reportRoutes.post("/report/:slug/review", async (c) => {
  const { edition, refusal } = await editor(c);
  if (!edition) return refusal;
  const body = (await c.req.json().catch(() => null)) as { answers?: unknown } | null;
  const answers = readAnswers(body?.answers);
  if ("error" in answers) return c.json(answers, 400);
  await saveReview(edition.slug, answers);
  return c.json({ ok: true });
});

reportRoutes.post("/report/:slug/notes/:id/turns", async (c) => {
  const { edition, refusal } = await editor(c);
  if (!edition) return refusal;
  const body = (await c.req.json().catch(() => null)) as { text?: unknown } | null;
  const text = said(body?.text);
  if (!text) return c.json({ error: "Say something first." }, 400);
  return (await addTurn(edition, c.req.param("id"), "editor", text)) ? c.json({ ok: true }) : c.json({ error: "Not found." }, 404);
});

reportRoutes.post("/report/:slug/notes/:id/remove", async (c) => {
  const { edition, refusal } = await editor(c);
  if (!edition) return refusal;
  return (await removeNote(edition, c.req.param("id"))) ? c.json({ ok: true }) : c.json({ error: "That note is part of the published edition and stays." }, 400);
});
