import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { addDefault, addDefaultByName, addMine, findThings, loadDefaults, pushDefault, removeDefault, setDefaultActive } from "../admin.js";
import { ADMIN_SECTIONS, AdminPage } from "../pages/site/AdminPage.js";
import { NotFoundPage } from "../pages/site/AnalysisPage.js";
import { viewerFrom } from "./auth.js";

// The site's settings, for administrators only. To anyone else, signed in or
// not, these addresses do not exist.
//
//   GET  /admin                    the first section
//   GET  /admin/<section>          one section of settings
//   POST /admin/hidden/...         changes to the default hide list
//
// Every change is a plain form post that comes back to the page with a line
// saying what was done.

export const adminRoutes = new Hono();

const admin = async (c: Context) => {
  const viewer = await viewerFrom(c);
  return viewer?.admin ? viewer : null;
};
const missing = async (c: Context) => c.html(<NotFoundPage viewer={await viewerFrom(c)} />, 404);
// A change must come from one of this site's own pages.
const fromHere = (c: Context): boolean => {
  const home = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin;
  return c.req.header("origin") === home;
};
const back = (c: Context, note: string) => c.redirect(`/admin/hidden?note=${encodeURIComponent(note)}`, 303);

adminRoutes.get("/admin", async (c) => ((await admin(c)) ? c.redirect(`/admin/${ADMIN_SECTIONS[0]!.id}`) : missing(c)));

adminRoutes.get("/admin/:section", async (c) => {
  const viewer = await admin(c);
  const section = ADMIN_SECTIONS.find((s) => s.id === c.req.param("section"));
  if (!viewer || !section) return missing(c);
  c.header("Cache-Control", "private, no-store");
  const q = (c.req.query("q") ?? "").trim();
  return c.html(<AdminPage viewer={viewer} section={section.id} note={c.req.query("note") ?? null} hidden={{ defaults: await loadDefaults(viewer.id), q, found: q ? await findThings(q) : [] }} />);
});

adminRoutes.post("/admin/hidden/:action", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const id = String(form.id ?? "");
  const name = String(form.name ?? "").trim();
  switch (c.req.param("action")) {
    case "add":
      return back(c, (await addDefault(id)) ? "Added to the list." : "That could not be added.");
    case "create": {
      const kind = form.kind === "term" ? "term" : "tool";
      return back(c, (await addDefaultByName(kind, name)) ? `Added "${name}" to the list.` : "That could not be added.");
    }
    case "mine": {
      const n = await addMine(viewer.id);
      return back(c, n ? `Added ${n} from your own hidden list.` : "Everything you have hidden is already on the list.");
    }
    case "active":
      return back(c, (await setDefaultActive(id, form.on === "1")) ? (form.on === "1" ? "New accounts will get it." : "New accounts will no longer get it.") : "No such entry.");
    case "remove":
      return back(c, (await removeDefault(id)) ? "Removed from the list. Accounts that already had it hidden keep it hidden." : "No such entry.");
    case "push": {
      const n = await pushDefault(id);
      return back(c, n == null ? "No such entry." : n === 0 ? "Every existing account already had it hidden." : `Hidden for ${n} existing ${n === 1 ? "account" : "accounts"}.`);
    }
    default:
      return missing(c);
  }
});
