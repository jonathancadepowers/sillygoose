import type { MiddlewareHandler } from "hono";

// The site sits behind Cloudflare, which is where its bot protection and
// rate limiting live. This file knows Cloudflare's addresses, and can turn
// away anything that reaches the app without passing through it.

// Cloudflare's published address ranges (https://www.cloudflare.com/ips/,
// read 2026-11-20). Every request that came through Cloudflare reaches
// Heroku from one of these.
const CLOUDFLARE_V4 = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
  "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
  "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
];
// The IPv6 ranges are whole /32s, bar one /29 (2a06:98c0 to 2a06:98c7).
const CLOUDFLARE_V6 = ["2400:cb00", "2606:4700", "2803:f800", "2405:b500", "2405:8100", "2c0f:f248"];

const v4ToNumber = (ip: string): number | null => {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    n = n * 256 + Number(part);
  }
  return n;
};

export function isCloudflare(ip: string): boolean {
  const n = v4ToNumber(ip);
  if (n !== null) {
    return CLOUDFLARE_V4.some((range) => {
      const [base, bits] = range.split("/") as [string, string];
      const size = 2 ** (32 - Number(bits));
      const start = v4ToNumber(base)!;
      return n >= start && n < start + size;
    });
  }
  const [a, b] = ip.toLowerCase().split(":");
  if (!a || !b) return false;
  if (CLOUDFLARE_V6.includes(`${a}:${b}`)) return true;
  return a === "2a06" && /^98c[0-7]$/.test(b);
}

// The address Heroku's router saw the request come from: the last entry of
// X-Forwarded-For. Earlier entries are whatever the sender claimed.
export const seenBy = (forwardedFor: string | undefined): string | null => forwardedFor?.split(",").pop()?.trim() || null;

// Turns away requests that did not come through Cloudflare. The app can also
// be reached at its Heroku address (and at Heroku directly with the site's
// name in the Host header), and neither route passes Cloudflare's bot
// protection. A page request that arrives that way is sent on to the real
// address; anything else is refused. The health check stays open.
//
// `enforce` is off outside production. In production REQUIRE_CLOUDFLARE=false
// switches it off without a deploy: needed if the Cloudflare proxy is ever
// turned off, or Cloudflare adds address ranges this file does not know yet.
export function makeCloudflareOnly(opts: { enforce: boolean; home: string }): MiddlewareHandler {
  if (!opts.enforce) return (_c, next) => next();
  return (c, next) => {
    if (c.req.path === "/health") return next();
    const seen = seenBy(c.req.header("x-forwarded-for"));
    if (seen && isCloudflare(seen)) return next();
    if (c.req.method === "GET" || c.req.method === "HEAD") {
      const url = new URL(c.req.url);
      return Promise.resolve(c.redirect(`${opts.home}${url.pathname}${url.search}`, 301));
    }
    return Promise.resolve(c.text("Not available at this address.", 403));
  };
}
