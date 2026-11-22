import type { WebSource } from "../../db/schema.js";
import { host, readPage, verifyLink } from "../links.js";

// Choosing the link for a tool or term.
//
// The model, with web search, proposes a page and says what the thing is
// properly called. Nothing it says is taken on trust: a link is kept only if
// the page exists now and there is evidence, outside the model's word, that
// the page is about this thing. Any one of these is evidence:
//   - the search itself returned that site (the old, only, rule);
//   - the address names the thing (github.com for "GitHub",
//     adobe.com/products/photoshop for "Photoshop");
//   - the page's own title or description names it.
// The old rule alone lost the best-known things: a search for "GitHub" comes
// back with Wikipedia and news, the model rightly proposes github.com, and
// github.com was thrown away for not being among the results.
//
// When the proposed page fails, the search's own results are tried: a site
// whose address names the thing, then a Wikipedia article that does.

const squash = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const FILLER = new Set(["the", "a", "an", "of", "and", "for", "by", "ai", "app", "inc", "labs", "io"]);

// The words of a name that a page about it would have to carry.
export function nameWords(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !FILLER.has(w));
  return words.length ? words : name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Does this text (an address, a title) name the thing? Every word of the
// name must be in it. A name of one very short word ("X", "Go") proves nothing.
export function speaksOf(text: string, name: string): boolean {
  const hay = squash(text);
  const words = nameWords(name);
  if (!words.length || squash(words.join("")).length < 3) return false;
  return words.every((w) => hay.includes(squash(w)));
}

// The part of an address that can name something: the host without its
// ending, and the path.
function addressText(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "").replace(/\.[a-z]{2,}$/i, "")} ${decodeURIComponent(u.pathname)}`;
  } catch {
    return "";
  }
}
export const addressSpeaksOf = (url: string, name: string): boolean => speaksOf(addressText(url), name);
// The site itself is named after the thing: github.com, cursor.sh, runwayml.com.
export function siteIsNamedFor(url: string, name: string): boolean {
  const h = host(url);
  if (!h) return false;
  const label = squash(h.replace(/\.[a-z]{2,}$/i, "").replace(/\.(co|com|org)$/i, ""));
  const n = squash(nameWords(name).join(""));
  return n.length >= 3 && (label.includes(n) || (label.length >= 4 && n.includes(label.split(".").pop() ?? label)));
}

// The site's name is the thing's name, letter for letter: x.com for "X". (The
// one case where a name too short to prove anything by being found in an
// address can still be matched.)
export function siteIsExactly(url: string, name: string): boolean {
  const h = host(url);
  return !!h && squash(h.replace(/\.[a-z]{2,}$/i, "")) === squash(name) && squash(name).length >= 1;
}

// Pages that are about everything, and so are nobody's own page.
const NOBODYS = /(^|\.)(youtube\.com|youtu\.be|reddit\.com|ycombinator\.com|google\.com|bing\.com|x\.com|twitter\.com|facebook\.com|linkedin\.com|tiktok\.com|instagram\.com|medium\.com|quora\.com|apple\.com\/podcasts)$/i;
const nobodys = (url: string): boolean => NOBODYS.test(host(url) ?? "");
const isWikipedia = (url: string): boolean => /(^|\.)wikipedia\.org$/i.test(host(url) ?? "");

// A site named for one version of a product ("kling3.io" for Kling 3.0, "seedream55.org"): not
// its maker's, who keeps every version on one site, but someone's built to catch searches.
export function lookAlike(url: string, names: string[]): boolean {
  const label = (host(url) ?? "").split(".").slice(-2, -1)[0] ?? "";
  const m = label.match(/^([a-z]+)-?\d+[a-z]{0,3}$/);
  if (!m) return false;
  return names.some((n) => /\d/.test(n) && squash(n.replace(/[\d.]+.*$/, "")) === m[1]);
}

const related = (a: string | null, b: string): boolean => !!a && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));
// The search returned this site (a grounding chunk's title is its domain, so that counts too).
export function searchReturned(url: string, sources: WebSource[]): boolean {
  const h = host(url);
  if (!h) return false;
  return sources.some((s) => related(host(s.url), h) || related(s.title?.replace(/^www\./, "").toLowerCase() || null, h));
}

const bare = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/+$/, "").toLowerCase();
const sameAddress = (a: string, b: string): boolean => bare(a) === bare(b);

export type Choice = { link: string | null; why: string; pageNames: string };

// `names`: what the video called it, and what the model says it is properly called.
export async function chooseLink(names: string[], proposed: string | null, sources: WebSource[]): Promise<Choice> {
  const named = (text: string) => names.some((n) => speaksOf(text, n));
  if (proposed && !lookAlike(proposed, names)) {
    // A page the search itself just returned exists, whatever our own knock at its door gets
    // (official sites turn automated visitors away in every way there is).
    const listed = sources.some((s) => sameAddress(s.url, proposed));
    const landed = (await verifyLink(proposed)) ?? (listed ? proposed : null);
    // A site that sends a visitor without an account to its sign-in page is still that site: keep the address asked for.
    const final = landed && /\/(login|log-in|signin|sign-in|signup|sign-up|auth|sso|accounts?)(\/|\?|$)/i.test(landed) && host(landed) && related(host(proposed), host(landed)!) ? proposed : landed;
    if (final) {
      // What the search called the pages of that site: the best word on what the thing is really named.
      const titles = sources.filter((s) => s.title && related(host(s.url), host(final) ?? "")).map((s) => s.title).join(" ");
      if (searchReturned(final, sources)) return { link: final, why: "search returned it", pageNames: titles };
      if (names.some((n) => addressSpeaksOf(final, n) || siteIsExactly(final, n))) return { link: final, why: "address names it", pageNames: `${addressText(final)} ${titles}` };
      const page = await readPage(final);
      if (page && named(page)) return { link: final, why: "page names it", pageNames: page };
    }
  }
  // The search's own results: a site named for the thing, then any page of
  // the thing's own whose address names it, then its Wikipedia article.
  const pages = sources.map((s) => s.url).filter((url) => /^https?:/i.test(url) && !/vertexaisearch/.test(url) && !nobodys(url) && !lookAlike(url, names));
  const pick = pages.find((url) => !isWikipedia(url) && names.some((n) => siteIsNamedFor(url, n))) ?? pages.find((url) => isWikipedia(url) && names.some((n) => addressSpeaksOf(url, n)));
  if (pick) {
    const final = await verifyLink(pick);
    if (final) return { link: final, why: "from the search results", pageNames: addressText(final) };
  }
  return { link: null, why: proposed ? "proposed page not verified" : "nothing proposed", pageNames: "" };
}

// Should the thing go by the name the model gives, in place of the one the
// video's captions gave? Only when the page we kept bears the new name out
// and does not bear out the old one: "Dessa" on a page that never says
// "Desta". A fuller form of the same name ("Adobe Photoshop" for
// "Photoshop") is not a correction.
export function nameCorrected(given: string, official: string, choice: Choice): boolean {
  const clean = official.trim();
  if (!choice.link || !clean || clean.length > 80) return false;
  // Spelling only (capitals, spaces, hyphens): taken, unless it merely drops the capitals.
  if (squash(clean) === squash(given)) {
    // The same letters with other joins, in a name with a version or size in it: a repository's
    // way of writing it ("DeepSeek-V4-Pro", "Qwen3.8"), not a better name than "DeepSeek V4 Pro".
    if (/\d/.test(given) && clean.replace(/[\s\-_]/g, "") === given.trim().replace(/[\s\-_]/g, "")) return false;
    // An encyclopedia's title starts with a capital whatever the word: no reason to give a term one.
    if (/wikipedia\.org/i.test(choice.link) && clean.slice(1) === given.trim().slice(1)) return false;
    return clean !== given.trim() && clean !== clean.toLowerCase();
  }
  // An abbreviation spelled out, or the reverse, is the same name said two ways: "MCP", "Model Context Protocol".
  const initials = (name: string) => name.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w[0]).join("").toLowerCase();
  if (initials(clean) === squash(given) || initials(given) === squash(clean)) return false;
  const evidence = `${addressText(choice.link)} ${choice.pageNames}`;
  if (speaksOf(clean, given) || speaksOf(given, clean)) return false; // one contains the other
  // A different version number is a different thing, not a mishearing: "K1.5" is never set right to "K3.1".
  const numbers = (name: string) => (name.match(/\d+/g) ?? []).join(".");
  if (numbers(clean) !== numbers(given)) return false;
  // A mishearing sounds like the real name: "Desta" for "Dessa". A name that
  // is nothing like the one given is another thing (its maker, the wider
  // subject its article is filed under), not this thing's proper name.
  if (!alike(squash(given), squash(clean))) return false;
  return speaksOf(evidence, clean) && !speaksOf(evidence, given);
}

// Two spellings close enough to be one name misheard: at most a third of the letters differ.
function alike(a: string, b: string): boolean {
  const most = Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.34));
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]! <= most;
}
