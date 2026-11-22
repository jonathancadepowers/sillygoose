import { config } from "../../config.js";

// A plain web search (Brave's Search API): a query in, a short list of pages
// out. Used to find a tool's own site. It costs a small fraction of what a
// model's built-in web search does, and what to make of the results is left
// to our own checks (see analysis/enrichment/choose.ts).

export type WebResult = { url: string; title: string; description: string };

export const webSearchReady = (): boolean => config.BRAVE_SEARCH_API_KEY.length > 0;

const plain = (text: unknown): string => (typeof text === "string" ? text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "");

export async function webSearch(query: string, count = 8): Promise<WebResult[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query.slice(0, 300))}&count=${count}&text_decorations=false`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { accept: "application/json", "x-subscription-token": config.BRAVE_SEARCH_API_KEY }, signal: AbortSignal.timeout(10_000) });
    // Too many at once: wait a moment and ask again.
    if (res.status === 429 && attempt < 4) {
      await new Promise((r) => setTimeout(r, 1100 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`web search failed (${res.status})`);
    const body = (await res.json()) as { web?: { results?: { url?: unknown; title?: unknown; description?: unknown }[] } };
    return (body.web?.results ?? [])
      .filter((r) => typeof r.url === "string" && /^https?:/i.test(r.url))
      .map((r) => ({ url: r.url as string, title: plain(r.title), description: plain(r.description).slice(0, 240) }));
  }
}
