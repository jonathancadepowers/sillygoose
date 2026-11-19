// A link is stored only if it exists right now. This is the mechanical
// guarantee behind "links are never invented": the model proposes, we check.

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
  return { finalUrl: current, status: null };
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
