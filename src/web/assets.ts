import { statSync } from "node:fs";

// Built asset files keep fixed names (site.css, site.js), so browsers can
// hold on to an old copy. Appending the file's modified time as a query
// string changes the URL whenever the file changes, which forces a refetch.
export function asset(name: string): string {
  try {
    const v = Math.floor(statSync(`./public/assets/${name}`).mtimeMs).toString(36);
    return `/assets/${name}?v=${v}`;
  } catch {
    return `/assets/${name}`;
  }
}
