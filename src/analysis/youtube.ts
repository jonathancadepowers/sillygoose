// Accepts the common YouTube URL shapes and a bare 11-character ID.
const ID = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (ID.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s.includes("://") ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
  else if (host === "youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?]+)/);
      id = m?.[1] ?? null;
    }
  }
  return id && ID.test(id) ? id : null;
}

export const canonicalUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

// Whether a video may be played inside another site's page. YouTube's oEmbed
// endpoint needs no key and no model: it answers 200 for a video that can be
// embedded, and a 4xx for one that cannot (401 when its owner has turned
// embedding off, 403 when it is private, 400 or 404 when it is gone).
// Anything else (an outage, a rate limit, a timeout) is "don't know": null.
export async function checkEmbeddable(videoId: string): Promise<boolean | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl(videoId))}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return true;
    if (res.status >= 400 && res.status < 500 && res.status !== 429) return false;
    return null;
  } catch {
    return null;
  }
}
