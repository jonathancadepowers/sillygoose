import { Hono } from "hono";
import { ensureProfile, loadProfile, profilePath, removeHeart, setHeart, setHeartNote, updateProfile, type HeartWhat } from "../profile.js";
import { ProfilePage } from "../pages/site/ProfilePage.js";
import { NotFoundPage } from "../pages/site/AnalysisPage.js";
import { viewerFrom } from "./auth.js";
import { sender } from "./notebook.js";

// Public profiles (src/web/profile.ts).
//
//   GET  /@<handle>             someone's profile; its owner also gets the editing buttons
//   GET  /profile               the signed-in person's own profile (made if need be)
//   POST /me/hearts             {kind: "insight", item} or {kind: "video", source}, on, note?
//   POST /me/hearts/<id>/note   {note}: the comment under one of them
//   POST /me/hearts/<id>/off    takes one of them off (the profile's Unshare)
//   POST /me/profile            {name, handle, bio}
//
// The POSTs act only for the person signed in on the request.

export const profileRoutes = new Hono();

profileRoutes.get("/profile", async (c) => {
  const viewer = await viewerFrom(c);
  c.header("Cache-Control", "private, no-store");
  if (!viewer) return c.redirect("/", 302);
  return c.redirect(profilePath((await ensureProfile(viewer.id)).handle), 302);
});

profileRoutes.get("/:at{@[A-Za-z0-9-]{2,31}}", async (c) => {
  const viewer = await viewerFrom(c);
  const at = c.req.param("at").slice(1);
  const profile = await loadProfile(at);
  c.header("Cache-Control", "private, no-store");
  if (!profile) return c.html(<NotFoundPage viewer={viewer} />, 404);
  // An address typed in capitals goes to its lower-case self.
  if (at !== profile.user.handle) return c.redirect(profilePath(profile.user.handle), 301);
  return c.html(<ProfilePage viewer={viewer} profile={profile} owner={viewer?.id === profile.user.id} />);
});

profileRoutes.post("/me/hearts", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { kind?: unknown; item?: unknown; source?: unknown; on?: unknown; note?: unknown } | null;
  const what: HeartWhat | null =
    body?.kind === "insight" ? { kind: "insight", item: String(body.item ?? "") } : body?.kind === "video" ? { kind: "video", source: String(body.source ?? "") } : null;
  if (!what) return c.json({ error: "Not understood." }, 400);
  const r = await setHeart(viewer.id, what, body?.on === true, body?.note);
  return r ? c.json(r) : c.json({ error: "Not found." }, 404);
});

profileRoutes.post("/me/hearts/:id/note", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { note?: unknown } | null;
  const r = await setHeartNote(viewer.id, c.req.param("id"), body?.note ?? null);
  if (r === undefined) return c.json({ error: "Keep it to 280 characters." }, 400);
  return r ? c.json(r) : c.json({ error: "Not found." }, 404);
});

profileRoutes.post("/me/hearts/:id/off", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const r = await removeHeart(viewer.id, c.req.param("id"));
  return r ? c.json(r) : c.json({ error: "Not found." }, 404);
});

profileRoutes.post("/me/profile", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { name?: unknown; handle?: unknown; bio?: unknown } | null;
  const r = await updateProfile(viewer.id, body ?? {});
  return "error" in r ? c.json(r, 400) : c.json({ ...r, profile: profilePath(r.handle) });
});
