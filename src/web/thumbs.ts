import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { sources } from "../db/schema.js";

// A video's thumbnail, for the library's cards. It is fetched from YouTube here, by the site, and
// passed on, so that a visitor's browser asks only Silly Goose for it: the privacy page promises
// that nothing is loaded from YouTube until a video is played. Only the thumbnails of videos the
// site has are served, and each is kept by the browser and by Cloudflare for a week.
const ID = /^[A-Za-z0-9_-]{11}$/;
const known = new Map<string, boolean>();

export async function thumbnail(videoId: string): Promise<Response | null> {
  if (!ID.test(videoId)) return null;
  let ours = known.get(videoId);
  if (ours === undefined) {
    ours = !!(await db.query.sources.findFirst({ where: and(eq(sources.kind, "youtube"), eq(sources.externalId, videoId)), columns: { id: true } }));
    if (ours) known.set(videoId, true);
  }
  if (!ours) return null;
  // 320 by 180: the size a card shows, at twice that for sharp screens it would be hqdefault (with bars).
  const res = await fetch(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok) return null;
  return new Response(await res.arrayBuffer(), {
    headers: { "Content-Type": res.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "public, max-age=604800, immutable" },
  });
}
