import type { MiddlewareHandler } from "hono";

// One address for the site: https, and the bare domain.
//
// The site can also be reached over plain http and under "www.". Neither
// will do once people sign in: a browser throws away a secure cookie it is
// handed over http (so a sign-in begun there cannot be finished), and a
// visitor signed in at one name is not at the other. So a page asked for
// any other way is sent on to the one true address.
//
// Behind Heroku's router the app itself always speaks plain http; how the
// visitor's request arrived is in X-Forwarded-Proto.

// Where a request should be sent instead, or null if it is fine as it is.
export function canonicalAddress(asked: { host?: string; proto?: string; method: string; pathAndQuery: string }, home: URL): string | null {
  if (asked.method !== "GET" && asked.method !== "HEAD") return null;
  const insecure = home.protocol === "https:" && asked.proto?.split(",")[0]?.trim() === "http";
  const www = asked.host === `www.${home.host}`;
  return insecure || www ? `${home.origin}${asked.pathAndQuery}` : null;
}

export function makeCanonical(opts: { enforce: boolean; home: string }): MiddlewareHandler {
  const home = new URL(opts.home);
  return async (c, next) => {
    if (opts.enforce && c.req.path !== "/health") {
      const url = new URL(c.req.url);
      const to = canonicalAddress({ host: c.req.header("host"), proto: c.req.header("x-forwarded-proto"), method: c.req.method, pathAndQuery: url.pathname + url.search }, home);
      if (to) return c.redirect(to, 301);
    }
    await next();
  };
}
