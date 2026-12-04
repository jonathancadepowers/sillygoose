import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { addDefault, findThings, loadDefaults, removeDefault } from "../admin.js";
import { ADMIN_SECTIONS, AdminPage, DraftsList, type DraftsData } from "../pages/site/AdminPage.js";
import { NotFoundPage } from "../pages/site/AnalysisPage.js";
import { viewerFrom } from "./auth.js";
import { loadLibrary, rerunAnalysis } from "./analyses.js";
import { addNickname, listThings, removeNickname, renameThing } from "../names.js";
import { findChannel, followChannel, isGroup, loadChannels, unfollowChannel, videoCounts } from "../../ingest/followed.js";
import { loadChecks } from "../../ingest/checks.js";
import { deleteDraft, listDrafts, nextNumber, publishDraft } from "../editionDrafts.js";
import { boxDays, listJobs, removeJob, startJob } from "../editionJobs.js";

// The site's settings, for administrators only. To anyone else, signed in or
// not, these addresses do not exist.
//
//   GET  /admin                    the first section
//   GET  /admin/<section>          one section of settings
//   POST /admin/channels/...       the YouTube channels followed for Field Notes
//   POST /admin/hidden/...         changes to the default hide list
//   POST /admin/rerun/run          a fresh analysis of a video already here
//   POST /admin/names/...          what a tool or term is called, and its nicknames
//   POST /admin/drafts/...         an issue of Field Notes published, a draft deleted, or a failed one removed
//   POST /admin/drafts/new         a new draft started: {"from", "to"}, answered with the list as it now stands
//   GET  /admin/drafts/rows        the list of drafts as it stands now, for the page to keep up with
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
  return c.html(<AdminPage viewer={viewer} section={section.id} note={c.req.query("note") ?? null} hidden={{ defaults: await loadDefaults(), q, found: q ? await findThings(q) : [] }} videos={section.id === "rerun" ? await loadLibrary() : []} names={section.id === "names" ? { q, things: await listThings(q) } : null} channels={section.id === "channels" ? { channels: await loadChannels(), videos: await videoCounts() } : null} checks={section.id === "checks" ? await loadChecks() : null} drafts={section.id === "drafts" ? await draftsData() : null} />);
});

const draftsData = async (): Promise<DraftsData> => ({ drafts: await listDrafts(), next: await nextNumber(), jobs: await listJobs(), days: await boxDays() });

// The list of drafts, with the ones being written or not written above them, as the page shows it.
adminRoutes.get("/admin/drafts/rows", async (c) => {
  if (!(await admin(c))) return missing(c);
  c.header("Cache-Control", "private, no-store");
  return c.html(<DraftsList {...await draftsData()} />);
});

// A new draft, from the New Draft box (src/client/drafts.ts): JSON from this site's own page. A day that
// will not do, a draft already being written, or the worker not reached, is answered in the words the
// box shows, and starts nothing. Started, it is answered with the list as it now stands.
adminRoutes.post("/admin/drafts/new", async (c) => {
  if (!(await admin(c))) return missing(c);
  if (!fromHere(c)) return c.json({ error: "That request did not come from this site." }, 403);
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return c.json({ error: "Not understood." }, 400);
  const body = (await c.req.json().catch(() => null)) as { from?: unknown; to?: unknown } | null;
  const started = await startJob(body?.from, body?.to);
  if (!started.ok) return c.json({ error: started.error }, started.status);
  c.header("Cache-Control", "private, no-store");
  return c.json({ ok: true, html: String(await (<DraftsList {...await draftsData()} />).toString()) });
});

adminRoutes.post("/admin/hidden/:action", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const id = String(form.id ?? "");
  switch (c.req.param("action")) {
    case "add":
      return back(c, (await addDefault(id)) ? "Hidden for everyone." : "That could not be added.");
    case "remove":
      return back(c, (await removeDefault(id)) ? "No longer hidden for everyone. Accounts that already had it hidden keep it hidden until they show it again." : "No such entry.");
    default:
      return missing(c);
  }
});

// The channels followed: one found on YouTube from what was typed and put on the list, one
// taken off, one put back.
adminRoutes.post("/admin/channels/:action", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const to = (note: string) => backTo(c, "channels", note);
  switch (c.req.param("action")) {
    case "add": {
      const group = String(form.group ?? "");
      if (!isGroup(group)) return to("Choose a group.");
      const found = await findChannel(String(form.channel ?? ""));
      if ("error" in found) return to(found.error);
      const done = await followChannel(found, group);
      return to(done === "already" ? `${found.name} is already followed.` : done === "back" ? `Following ${found.name} again.` : `Following ${found.name} from today.`);
    }
    case "remove": {
      const id = String(form.id ?? "");
      const name = (await loadChannels()).find((x) => x.id === id)?.name ?? "That channel";
      return to((await unfollowChannel(id)) ? `${name} is no longer followed. Its videos already analysed stay on the site.` : "No such channel.");
    }
    case "back": {
      const known = (await loadChannels()).find((x) => x.id === String(form.id ?? ""));
      if (!known) return to("No such channel.");
      await followChannel(known, isGroup(known.group) ? known.group : "builders");
      return to(`Following ${known.name} again.`);
    }
    default:
      return missing(c);
  }
});

// A draft of Field Notes made public as the next issue, or deleted with its notes. Pressed twice
// (in two tabs), the second finds nothing to do and says so.
adminRoutes.post("/admin/drafts/:action", async (c) => {
  const viewer = await admin(c);
  if (!viewer) return missing(c);
  if (!fromHere(c)) return c.text("That request did not come from this site.", 403);
  const form = await c.req.parseBody();
  const slug = String(form.id ?? "");
  const to = (note: string) => backTo(c, "drafts", note);
  const gone = "That draft is no longer here.";
  switch (c.req.param("action")) {
    case "publish": {
      const done = await publishDraft(slug);
      return to(done ? `Published as Issue ${String(done.number).padStart(2, "0")}: \u201c${done.headline}\u201d. It is at /report/${slug}.` : gone);
    }
    case "delete": {
      const done = await deleteDraft(slug);
      return to(done ? `Deleted the draft \u201c${done.headline}\u201d.` : gone);
    }
    // A draft that could not be written, taken off the list. It asks nothing, and is gone on every device.
    case "remove":
      return to((await removeJob(slug)) ? "Removed." : "That row is no longer here.");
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
  const q = String(form.q ?? "").trim();
  const list = `/admin/names${q ? `?q=${encodeURIComponent(q)}` : ""}`;
  // Back to the row that was changed (under whatever id it has now). The change itself is the answer.
  const row = (to: string | null) => c.redirect(to ? `${list}#t-${to}` : `${list}${q ? "&" : "?"}note=${encodeURIComponent("That could not be done.")}`, 303);
  switch (c.req.param("action")) {
    case "rename":
      return row(await renameThing(id, name));
    case "nick-add":
      return row((await addNickname(id, name)) ? id : null);
    case "nick-remove":
      return row(await removeNickname(id));
    default:
      return missing(c);
  }
});
