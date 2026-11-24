import { Hono, type Context } from "hono";
import { config, isProduction } from "../../config.js";
import { viewerFrom } from "./auth.js";
import { sender } from "./notebook.js";
import { countView, deleteShare, insightCounts, INTRO_MAX, loadShare, setDisplayName, setIntro, setMoments, setNote, setStart, shareItem, shareVideo } from "../shares.js";
import { EmbedPage, embedHeight, ShareGonePage, SharePage, usualIntro } from "../pages/site/SharePage.js";

// Shared insights.
//
//   GET  /s/<id>            the share page
//   GET  /s/<id>/embed      the card other sites put in an iframe (the one page that may be framed)
//   GET  /oembed?url=...    oEmbed, so blogging tools turn a pasted share link into the card
//   POST /me/shares         {item}: share it, or find the share already made; {needName} the first time
//   POST /me/video-shares   {items: [3]}: share the whole video with three moments from it
//   POST /s/<id>/moments    {items: [3]}: a video share's moments, swapped
//   POST /me/name           {name}: the name shown on your shares
//   POST /s/<id>/note       {note}: the sharer's note (empty: none)
//   POST /s/<id>/start      {seconds}: where the video starts
//   POST /s/<id>/intro      {intro}: the words after the sharer's name, for this share
//   POST /s/<id>/delete     the sharer, or an administrator

export const shareRoutes = new Hono();

const originOf = (c: Context): string => (isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin);

shareRoutes.get("/s/:id", async (c) => {
  const viewer = await viewerFrom(c);
  const share = await loadShare(c.req.param("id"));
  c.header("Cache-Control", "private, no-store");
  if (!share) return c.html(<ShareGonePage viewer={viewer} />, 404);
  if (viewer?.id !== share.userId) void countView(share.id).catch(() => {});
  return c.html(<SharePage share={share} viewer={viewer} origin={originOf(c)} counts={await insightCounts(share.sourceId)} />);
});

shareRoutes.get("/s/:id/embed", async (c) => {
  const share = await loadShare(c.req.param("id"));
  // Any site may show this one page in a frame; every other page refuses (server.tsx).
  c.header("Content-Security-Policy", "frame-ancestors *");
  c.header("Cache-Control", "public, max-age=300");
  if (share) void countView(share.id).catch(() => {});
  return c.html(<EmbedPage share={share} origin={originOf(c)} />, share ? 200 : 404);
});

shareRoutes.get("/oembed", async (c) => {
  const origin = originOf(c);
  const raw = c.req.query("url") ?? "";
  let id: string | null = null;
  try {
    const u = new URL(raw);
    const m = u.pathname.match(/^\/s\/([a-z0-9]+)\/?$/);
    if (m && (u.origin === origin || u.hostname.endsWith("sillygoose.tv"))) id = m[1]!;
  } catch {
    id = null;
  }
  const share = id ? await loadShare(id) : null;
  if (!share) return c.json({ error: "Not found." }, 404);
  if ((c.req.query("format") ?? "json") !== "json") return c.json({ error: "Only json." }, 501);
  const maxwidth = Number(c.req.query("maxwidth")) || 640;
  const width = Math.max(280, Math.min(640, maxwidth));
  const height = embedHeight(share);
  const title = share.kind === "video" ? (share.video.title ?? "A video worth watching") : share.title;
  return c.json({
    version: "1.0",
    type: "rich",
    provider_name: "Silly Goose",
    provider_url: `${origin}/`,
    title,
    author_name: share.sharer,
    width,
    height,
    thumbnail_url: `${origin}/thumb/${encodeURIComponent(share.video.externalId)}.jpg`,
    thumbnail_width: 480,
    thumbnail_height: 360,
    html: `<iframe src="${origin}/s/${share.publicId}/embed" width="${width}" height="${height}" style="border:0;max-width:100%" title="Silly Goose: ${title.replace(/[<>&"]/g, "")}" loading="lazy"></iframe>`,
  });
});

shareRoutes.post("/me/shares", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { item?: unknown } | null;
  const r = await shareItem(viewer.id, viewer.displayName, String(body?.item ?? ""));
  if ("error" in r) return c.json({ error: r.error }, r.status);
  return c.json(r);
});

shareRoutes.post("/me/video-shares", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { items?: unknown } | null;
  const r = await shareVideo(viewer.id, viewer.displayName, body?.items);
  if ("error" in r) return c.json({ error: r.error }, r.status);
  return c.json(r);
});

shareRoutes.post("/s/:id/moments", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const share = await loadShare(c.req.param("id"));
  if (!share || share.userId !== viewer.id) return c.json({ error: "Not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { items?: unknown } | null;
  return (await setMoments(share, body?.items)) ? c.json({ path: `/s/${share.publicId}` }) : c.json({ error: "Pick exactly three moments from this video." }, 400);
});

shareRoutes.post("/me/name", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const body = (await c.req.json().catch(() => null)) as { name?: unknown } | null;
  const name = await setDisplayName(viewer.id, body?.name);
  return name ? c.json({ name }) : c.json({ error: "Use 2 to 40 characters, and no email address or link." }, 400);
});

shareRoutes.post("/s/:id/note", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const share = await loadShare(c.req.param("id"));
  if (!share || share.userId !== viewer.id) return c.json({ error: "Not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { note?: unknown } | null;
  const note = await setNote(share, body?.note);
  return note === undefined ? c.json({ error: "Keep it to 280 characters." }, 400) : c.json({ note });
});

shareRoutes.post("/s/:id/intro", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const share = await loadShare(c.req.param("id"));
  if (!share || share.userId !== viewer.id) return c.json({ error: "Not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { intro?: unknown } | null;
  const intro = await setIntro(share, body?.intro, usualIntro(share));
  return intro === undefined ? c.json({ error: `Keep it to ${INTRO_MAX} characters.` }, 400) : c.json({ intro });
});

shareRoutes.post("/s/:id/start", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const share = await loadShare(c.req.param("id"));
  if (!share || share.userId !== viewer.id) return c.json({ error: "Not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { seconds?: unknown } | null;
  const start = await setStart(share, body?.seconds);
  return start === undefined ? c.json({ error: "Not a time." }, 400) : c.json({ start });
});

shareRoutes.post("/s/:id/delete", async (c) => {
  const { viewer, refusal } = await sender(c);
  if (!viewer) return refusal;
  const share = await loadShare(c.req.param("id"));
  if (!share || (share.userId !== viewer.id && !viewer.admin)) return c.json({ error: "Not found." }, 404);
  await deleteShare(share);
  return c.json({ deleted: true });
});
