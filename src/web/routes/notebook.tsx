import { Hono } from "hono";
import { config, isProduction } from "../../config.js";
import { ITEM_MARK_KINDS, type ItemMarkKind } from "../../db/schema.js";
import { loadNotebook, setMark } from "../notebook.js";
import { NotebookPage } from "../pages/site/NotebookPage.js";
import { viewerFrom } from "./auth.js";

// The Notebook page, and the one endpoint its buttons use.
//
//   GET  /notebook                 the signed-in person's own notebook
//   POST /me/items/<item>/<kind>   kind: love | pin | played, body {"on": true|false}
//
// Both act only for the person signed in on the request.

export const notebookRoutes = new Hono();

notebookRoutes.get("/notebook", async (c) => {
  const viewer = await viewerFrom(c);
  c.header("Cache-Control", "private, no-store");
  return c.html(<NotebookPage viewer={viewer} notebook={viewer ? await loadNotebook(viewer.id) : null} />);
});

notebookRoutes.post("/me/items/:item/:kind", async (c) => {
  // Sent only by the site's own script: JSON, and from this site.
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return c.json({ error: "Not understood." }, 400);
  const home = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin;
  const from = c.req.header("origin");
  if (from && from !== home) return c.json({ error: "That request did not come from this site." }, 403);
  const viewer = await viewerFrom(c);
  if (!viewer) return c.json({ error: "Sign in first." }, 401);
  const kind = c.req.param("kind") as ItemMarkKind;
  if (!ITEM_MARK_KINDS.includes(kind)) return c.json({ error: "Not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { on?: unknown } | null;
  // A moment once played stays played.
  const on = kind === "played" ? true : body?.on === true;
  const done = await setMark(viewer.id, c.req.param("item"), kind, on);
  return done ? c.json({ on }) : c.json({ error: "Not found." }, 404);
});
