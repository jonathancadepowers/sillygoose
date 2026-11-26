// Web addresses in a person's own words (a profile's bio), made into links:
// "https://…", "www.…", or a bare domain such as "jpowers.io" or
// "sillygoose.tv/@jo". Punctuation after one (a full stop, a comma, a closing
// bracket) stays text. An email address is left alone. Links go only to http(s).

export type LinkPart = string | { href: string; text: string };

const FIND = /(?:https?:\/\/|www\.)[^\s<>"]+|\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\b(?:\/[^\s<>"]*)?/gi;
const TRAIL = /[.,;:!?'")\]]+$/;

export function linkify(text: string): LinkPart[] {
  const parts: LinkPart[] = [];
  let at = 0;
  for (const m of text.matchAll(FIND)) {
    const start = m.index ?? 0;
    // Part of an email address (or a handle like @name.tv): not a link.
    if (start > 0 && text[start - 1] === "@") continue;
    let found = m[0];
    const tail = found.match(TRAIL)?.[0] ?? "";
    found = found.slice(0, found.length - tail.length);
    if (!found) continue;
    if (/@/.test(found.replace(/^https?:\/\/[^/]*/, "")) && !/^https?:\/\//i.test(found)) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push({ href: /^https?:\/\//i.test(found) ? found : `https://${found}`, text: found });
    at = start + found.length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}
