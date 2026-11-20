// What every way of signing in shares.

// A sign-in that cannot go ahead, with a sentence fit to show the visitor.
export class SignInRefused extends Error {}

// Where to go after signing in or out: a path on this site and nothing else.
export function safeNext(next: string | undefined | null, origin?: string): string {
  if (!next) return "/";
  let path = next;
  // A whole address (the Referer header) counts only when it is this site's.
  if (/^https?:\/\//i.test(next)) {
    try {
      const url = new URL(next);
      if (!origin || url.origin !== origin) return "/";
      path = url.pathname + url.search;
    } catch {
      return "/";
    }
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.startsWith("/auth/")) return "/";
  return path;
}
