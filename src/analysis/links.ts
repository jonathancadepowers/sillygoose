// A link is stored only if it exists right now. This is the mechanical
// guarantee behind "links are never invented": the model proposes, we check.

import { isFetchable } from "./publicUrl.js";

const TIMEOUT_MS = 8_000;
const MAX_HOPS = 5;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

type Probe = { finalUrl: string; status: number | null };

// Follows redirects by hand so we learn the final URL even when the final
// page refuses automated clients (403 from bot protection is common on
// official sites and still proves the page exists).
async function probe(url: string, method: "HEAD" | "GET"): Promise<Probe> {
  let current = url;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    // Only ever an ordinary public address, at every hop (publicUrl.ts).
    if (!(await isFetchable(current))) return { finalUrl: current, status: null };
    const res = await fetch(current, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": UA, accept: "text/html,*/*" },
    });
    try { await res.body?.cancel(); } catch { /* ignore */ }
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    return { finalUrl: current, status: res.status };
  }
  // Still being sent on after five hops: a site passing a visitor with no
  // cookies back and forth through its sign-in (ai.google.dev does). The
  // page is there; the address asked for is the one to keep.
  return { finalUrl: url, status: 302 };
}

// Returns the final URL if the page exists, else null. "Exists" means the
// host answered with anything other than 404/410/5xx; a 401/403/429 counts
// as existing. DNS failure, timeout, or 404 means no link.
export async function verifyLink(url: string): Promise<string | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  let last: Probe | null = null;
  for (const method of ["HEAD", "GET"] as const) {
    try {
      last = await probe(url, method);
    } catch {
      continue; // network error or timeout: try the other method
    }
    const s = last.status;
    if (s == null) return null;
    if (s < 400) return last.finalUrl;
    if (s === 404 || s === 410 || s >= 500) {
      if (method === "HEAD") continue; // some servers only serve GET
      return null;
    }
    return last.finalUrl; // 401/403/429 etc.: exists, blocks bots
  }
  return null;
}

// Grounding chunks from Gemini arrive as redirect URLs. Resolve each to the
// page it points at so what we store is the real source.
export async function resolveSources<T extends { url: string }>(sources: T[]): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  await Promise.all(
    sources.map(async (s) => {
      let url = s.url;
      try {
        url = (await probe(s.url, "HEAD")).finalUrl;
      } catch {
        try { url = (await probe(s.url, "GET")).finalUrl; } catch { /* keep redirect URL */ }
      }
      if (seen.has(url)) return;
      seen.add(url);
      out.push({ ...s, url });
    }),
  );
  return out;
}

// Hostname of a URL, without "www.", for comparing a proposed link against sources.
export function host(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

// What a page says it is: its title, its description and its first heading,
// as one line of text. Null when it cannot be read (many official sites turn
// automated readers away; that is not evidence either way).
export async function readPage(url: string): Promise<string | null> {
  try {
    // Redirects followed by hand, so every hop is checked as a public address (publicUrl.ts).
    let current = url;
    let res: Response | null = null;
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (!(await isFetchable(current))) return null;
      res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": UA, accept: "text/html,*/*" } });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        await res.body?.cancel().catch(() => undefined);
        current = new URL(loc, current).toString();
        res = null;
        continue;
      }
      break;
    }
    if (!res) return null;
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "")) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const html = (await res.text()).slice(0, 300_000);
    const grab = (re: RegExp) => (html.match(re)?.[1] ?? "").replace(/<[^>]+>/g, " ");
    const parts = [
      grab(/<title[^>]*>([\s\S]*?)<\/title>/i),
      grab(/<meta[^>]+(?:name|property)=["'](?:og:title|twitter:title)["'][^>]*content=["']([^"']*)["']/i),
      grab(/<meta[^>]+(?:name|property)=["'](?:og:site_name|application-name)["'][^>]*content=["']([^"']*)["']/i),
      grab(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["']/i),
      grab(/<h1[^>]*>([\s\S]*?)<\/h1>/i),
    ];
    const text = parts.join(" ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
    return text || null;
  } catch {
    return null;
  }
}

// A video's description, with each link written as the page it leads to. Makers often link
// through their own short or tracking addresses (go.example.com/17-insane-github-3), which say
// nothing; the page at the end (github.com/os6/nospeaker) names the thing. Each link is
// followed the same safe way as any other (public addresses only, checked at every hop), all
// at once, and the whole lookup gives up after `budgetMs`, keeping whatever it has by then.
// A link that cannot be followed, or that lands where it started, is left as written.
export async function describeLinks(text: string, budgetMs = 10_000): Promise<string> {
  const found = [...new Set(text.match(LINK) ?? [])].slice(0, 40);
  if (!found.length) return text;
  const landed = new Map<string, string>();
  await Promise.race([
    Promise.all(
      found.map(async (url) => {
        const end = await verifyLink(url).catch(() => null);
        if (end) landed.set(url, end);
      }),
    ),
    new Promise((r) => setTimeout(r, budgetMs)),
  ]);
  return rewriteLinks(text, landed);
}

const LINK = /https?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/g;

// The tracking parameters a link picks up on its way (utm_source and the like), which only
// lengthen it.
export function withoutTracking(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|ref$|si$)/i.test(k)) u.searchParams.delete(k);
    return u.toString().replace(/\?$/, "");
  } catch {
    return url;
  }
}

// The text with each link that leads somewhere else written as where it leads.
export function rewriteLinks(text: string, landed: Map<string, string>): string {
  return text.replace(LINK, (url) => {
    const end = landed.get(url);
    if (!end) return url;
    const clean = withoutTracking(end);
    return clean === withoutTracking(url) ? url : clean;
  });
}
