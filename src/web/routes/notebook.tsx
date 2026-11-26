import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { ITEM_MARK_KINDS, users, type ItemMarkKind } from "../../db/schema.js";
import { loadNotebook, setHidden, setMark, unhide } from "../notebook.js";
import { addDefault } from "../admin.js";
import { profileCount } from "../profile.js";
import { NotebookPage } from "../pages/site/NotebookPage.js";
import { viewerFrom } from "./auth.js";

// The Notebook page, and the one endpoint its buttons use.
//
//   GET  /notebook                 the signed-in person's own notebook
//   POST /me/items/<item>/<kind>   kind: pin | played | hide, body {"on": true|false}
//   POST /me/hidden/<thing>        shows a hidden thing again
//
// Both act only for the person signed in on the request.

export const notebookRoutes = new Hono();

notebookRoutes.get("/notebook", async (c) => {
  const viewer = await viewerFrom(c);
  c.header("Cache-Control", "private, no-store");
  return c.html(<NotebookPage viewer={viewer} notebook={viewer ? await loadNotebook(viewer.id) : null} onProfile={viewer ? await profileCount(viewer.id) : 0} />);
});

// Sent only by the site's own script: JSON, from this site, by someone signed in.
export const sender = async (c: Context) => {
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return { refusal: c.json({ error: "Not understood." }, 400) };
  const home = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin;
  const from = c.req.header("origin");
  if (from && from !== home) return { refusal: c.json({ error: "That request did not come from this site." }, 403) };
  const viewer = await viewerFrom(c);
  if (!viewer) return { refusal: c.json({ error: "Sign in first." }, 401) };
  return { viewer };
};

// The "early research preview" toast, put away for good on this account.
notebookRoutes.post("/me/preview/shut", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  await db.update(users).set({ previewShutAt: new Date() }).where(eq(users.id, viewer.id));
  return c.json({ shut: true });
});

notebookRoutes.post("/me/hidden/:thing", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  return (await unhide(viewer.id, c.req.param("thing"))) ? c.json({ on: false }) : c.json({ error: "Not found." }, 404);
});

notebookRoutes.post("/me/items/:item/:kind", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { on?: unknown } | null;
  if (c.req.param("kind") === "hide") {
    const hide = body?.on === true;
    const thing = await setHidden(viewer.id, c.req.param("item"), hide);
    if (!thing) return c.json({ error: "Not found." }, 404);
    // An administrator may hide it for everyone: it is then hidden at once for every
    // account, and for every visitor and new account after. From anyone else this is ignored.
    const scope = (body as { scope?: unknown } | null)?.scope;
    if (hide && viewer.admin && scope === "all") await addDefault(thing);
    return c.json({ on: hide });
  }
  const kind = c.req.param("kind") as ItemMarkKind;
  if (!ITEM_MARK_KINDS.includes(kind)) return c.json({ error: "Not found." }, 404);
  // A moment once played stays played.
  const on = kind === "played" ? true : body?.on === true;
  const done = await setMark(viewer.id, c.req.param("item"), kind, on);
  return done ? c.json({ on }) : c.json({ error: "Not found." }, 404);
});
