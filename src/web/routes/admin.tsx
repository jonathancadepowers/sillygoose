import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { addDefault, addDefaultByName, findThings, loadDefaults, pushDefault, removeDefault } from "../admin.js";
import { ADMIN_SECTIONS, AdminPage } from "../pages/site/AdminPage.js";
import { NotFoundPage } from "../pages/site/AnalysisPage.js";
import { viewerFrom } from "./auth.js";
import { loadLibrary, rerunAnalysis } from "./analyses.js";
import { addNickname, createThing, deleteThing, listThings, loadThing, removeNickname, renameThing, showNickname } from "../names.js";

// The site's settings, for administrators only. To anyone else, signed in or
// not, these addresses do not exist.
//
//   GET  /admin                    the first section
//   GET  /admin/<section>          one section of settings
//   POST /admin/hidden/...         changes to the default hide list
//   POST /admin/rerun/run          a fresh analysis of a video already here
//   POST /admin/names/...          what a tool or term is called, and its nicknames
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
const backTo = (c: Context, section: string, note: string) => c.redirect(`/admin/${section}?note=${encodeURIComponent(note)}`, 303);
const back = (c: Context, note: string) => backTo(c, "hidden", note);

adminRoutes.get("/admin", async (c) => ((await admin(c)) ? c.redirect(`/admin/${ADMIN_SECTIONS[0]!.id}`) : missing(c)));

adminRoutes.get("/admin/:section", async (c) => {
  const viewer = await admin(c);
  const section = ADMIN_SECTIONS.find((s) => s.id === c.req.param("section"));
  if (!viewer || !section) return missing(c);
  c.header("Cache-Control", "private, no-store");
  const q = (c.req.query("q") ?? "").trim();
  return c.html(<AdminPage viewer={viewer} section={section.id} note={c.req.query("note") ?? null} hidden={{ defaults: await loadDefaults(), q, found: q ? await findThings(q) : [] }} videos={section.id === "rerun" ? await loadLibrary() : []} names={section.id === "names" ? { q, things: c.req.query("id") ? [] : await listThings(q), thing: c.req.query("id") ? await loadThing(c.req.query("id")!) : null, picked: !!c.req.query("id") } : null} />);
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

adminRoutes.post("/admin/rerun/run", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const done = await rerunAnalysis(String(form.id ?? ""));
  return backTo(c, "rerun", done === "started" ? "Rerun started." : done === "busy" ? "That video is still being analysed." : "No such video.");
});

adminRoutes.post("/admin/names/:action", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const id = String(form.id ?? "");
  const name = String(form.name ?? "");
  // Back to the thing that was changed, under whatever id it has now.
  const thing = (to: string | null, done: string, failed = "That could not be done.") => c.redirect(to ? `/admin/names?id=${to}&note=${encodeURIComponent(done)}` : `/admin/names?note=${encodeURIComponent(failed)}`, 303);
  switch (c.req.param("action")) {
    case "rename":
      return thing(await renameThing(id, name), "Name changed. Every analysis shows it now.");
    case "nick-add":
      return thing((await addNickname(id, name)) ? id : null, "Nickname added.");
    case "nick-remove":
      return thing(await removeNickname(id), "Nickname removed. It is a thing of its own again.");
    case "nick-show":
      return thing(await showNickname(id), "Name changed. Every analysis shows it now.");
    case "create":
      return thing(await createThing(form.kind === "term" ? "term" : "tool", name), "Added.");
    case "delete":
      return backTo(c, "names", (await deleteThing(id)) ? "Deleted." : "No such thing.");
    default:
      return missing(c);
  }
});
