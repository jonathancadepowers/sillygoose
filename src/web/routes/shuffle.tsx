import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { config, isProduction } from "../../config.js";
import { viewerFrom } from "./auth.js";
import { ShufflePage } from "../pages/site/ShufflePage.js";
import { cleanPrefs, followedCount, forgetSeen, loadCard, loadPrefs, markSeen, moveSeen, pickNext, savePrefs, shufflerOf, type ShufflePrefs, type Shuffler } from "../shuffle.js";

// Shuffle: one insight at a time (shuffle.ts picks them, ShufflePage.tsx shows them).
//
//   GET  /shuffle            a new card for this person, by its own address
//   GET  /shuffle/<item>     that card (now counted as shown to this person)
//   GET  /shuffle/<item>.json  that card as data (the browser's back and forward)
//   POST /shuffle/next       {"seen": <the card now showing>, "exclude": [...], "ahead": [cards waiting], "kinds": ["tool", "term", "argument"]}: one more (no kinds: all three)
//   POST /shuffle/reset      forget what this person has been shown
//   POST /shuffle/prefs      {"kinds": [...], "range": "day"|"week"|"month"|null}: kept on the account
//
// Signed in, the filters (which kinds, how recent) are kept on the account, so
// they are as they were left on any device. Signed out, they start empty.
//
// Someone not signed in is known by a random id in the sg_shuffle cookie, kept
// for a year and used for nothing else. On signing in, what they were shown
// moves to their account and the cookie goes.

const COOKIE = "sg_shuffle";

export const shuffleRoutes = new Hono();

async function shufflerFor(c: Context, make: boolean): Promise<Shuffler | null> {
  const viewer = await viewerFrom(c);
  let cookieId = getCookie(c, COOKIE) ?? null;
  if (viewer) {
    if (cookieId) {
      await moveSeen(cookieId, viewer.id);
      deleteCookie(c, COOKIE, { path: "/" });
    }
    return shufflerOf(viewer.id, null);
  }
  if (!cookieId && make) {
    cookieId = randomBytes(18).toString("base64url");
    setCookie(c, COOKIE, cookieId, { httpOnly: true, sameSite: "Lax", secure: isProduction, path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return shufflerOf(null, cookieId);
}

// Sent only by the site's own script: JSON, from this site.
const fromSite = (c: Context): boolean => {
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return false;
  const home = isProduction ? config.PUBLIC_ORIGIN.replace(/\/$/, "") : new URL(c.req.url).origin;
  const from = c.req.header("origin");
  return !from || from === home;
};

shuffleRoutes.get("/shuffle", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const s = await shufflerFor(c, true);
  const prefs = s?.userId ? await loadPrefs(s.userId) : null;
  const next = await pickNext(s, [], [], prefs?.kinds ?? [], prefs?.range ?? null);
  if (next) return c.redirect(`/shuffle/${next}`, 302);
  const viewer = await viewerFrom(c);
  return c.html(<ShufflePage viewer={viewer} card={null} prefs={prefs} channels={await followedCount()} />);
});

shuffleRoutes.get("/shuffle/:id{[0-9a-f-]+\\.json}", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const s = await shufflerFor(c, false);
  const card = await loadCard(s, c.req.param("id").replace(/\.json$/, ""));
  return card ? c.json({ card }) : c.json({ error: "Not found." }, 404);
});

shuffleRoutes.get("/shuffle/:id{[0-9a-f-]+}", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const s = await shufflerFor(c, true);
  const card = await loadCard(s, c.req.param("id"));
  // Hidden, gone, or a video that can no longer be played here: another card instead.
  if (!card) return c.redirect("/shuffle", 302);
  if (s) await markSeen(s, card.id);
  const viewer = await viewerFrom(c);
  const prefs: ShufflePrefs | null = s?.userId ? await loadPrefs(s.userId) : null;
  return c.html(<ShufflePage viewer={viewer} card={card} prefs={prefs} channels={await followedCount()} />);
});

shuffleRoutes.post("/shuffle/next", async (c) => {
  if (!fromSite(c)) return c.json({ error: "Not understood." }, 400);
  c.header("Cache-Control", "private, no-store");
  const s = await shufflerFor(c, true);
  const body = (await c.req.json().catch(() => null)) as { seen?: unknown; exclude?: unknown; ahead?: unknown; kinds?: unknown; range?: unknown } | null;
  if (s && typeof body?.seen === "string") await markSeen(s, body.seen);
  const exclude = Array.isArray(body?.exclude) ? body.exclude.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  const { kinds, range } = cleanPrefs(body?.kinds, body?.range);
  const ahead = Array.isArray(body?.ahead) ? body.ahead.filter((x): x is string => typeof x === "string").slice(0, 5) : [];
  // A card that turns out not to be showable (gone since it was picked) is skipped.
  for (let tries = 0; tries < 3; tries++) {
    const id = await pickNext(s, exclude, ahead, kinds, range);
    if (!id) return c.json({ card: null, channels: await followedCount() });
    const card = await loadCard(s, id);
    if (card) return c.json({ card });
    exclude.push(id);
  }
  return c.json({ card: null, channels: await followedCount() });
});

shuffleRoutes.post("/shuffle/reset", async (c) => {
  if (!fromSite(c)) return c.json({ error: "Not understood." }, 400);
  const s = await shufflerFor(c, false);
  if (s) await forgetSeen(s);
  return c.json({ ok: true });
});

shuffleRoutes.post("/shuffle/prefs", async (c) => {
  if (!fromSite(c)) return c.json({ error: "Not understood." }, 400);
  const viewer = await viewerFrom(c);
  if (!viewer) return c.json({ kept: false });
  const body = (await c.req.json().catch(() => null)) as { kinds?: unknown; range?: unknown } | null;
  await savePrefs(viewer.id, cleanPrefs(body?.kinds, body?.range));
  return c.json({ kept: true });
});
