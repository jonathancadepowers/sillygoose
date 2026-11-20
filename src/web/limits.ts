import { createHmac } from "node:crypto";
import { and, count, eq, gt } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses } from "../db/schema.js";
import { config } from "../config.js";

// Anyone may send a link, and every new video costs money (a transcript, the
// model, web searches). One limit keeps that bounded for now: a visitor may
// start VISITOR_DAILY_LIMIT new analyses in any 24 hours. Only new work
// counts. Opening a video that has been analysed before is free and is never
// refused.
//
// A "visitor" is an IP address. That is rough (people behind one router share
// a count; someone who changes address gets a fresh one) but needs no
// accounts and no cookies, which is right for a first version.

const DAY_MS = 24 * 60 * 60 * 1000;

// Cloudflare's published address ranges (https://www.cloudflare.com/ips/,
// read 2026-11-20). The site may sit behind Cloudflare, and then every
// request reaches Heroku from one of these.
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

// The visitor's address. Behind Heroku's router the last entry of
// X-Forwarded-For is the address the router itself saw; earlier entries are
// whatever the client claimed. When that address is one of Cloudflare's, the
// request came through Cloudflare, which names the real visitor in
// CF-Connecting-IP. That header is believed only then: sent straight to
// Heroku by anyone else, it is ignored.
export function visitorAddress(forwardedFor: string | undefined, cfConnectingIp?: string): string | null {
  const seen = forwardedFor?.split(",").pop()?.trim();
  if (!seen) return null;
  const named = cfConnectingIp?.trim();
  return named && isCloudflare(seen) ? named : seen;
}

// Who is asking, as a key that cannot be turned back into an address: the
// visitor's IP, keyed-hashed. Null when the address is not known (local
// development), and then nothing is counted.
export function visitorKey(forwardedFor: string | undefined, cfConnectingIp?: string): string | null {
  const ip = visitorAddress(forwardedFor, cfConnectingIp);
  if (!ip) return null;
  // Keyed with a secret the server already has, so the hashes cannot be
  // reversed by trying every address.
  return createHmac("sha256", config.DATABASE_URL).update(ip).digest("hex").slice(0, 32);
}

// Why a new analysis may not be started, in words for the visitor; null when it may.
export function refusalFor(startedByVisitor: number, limit: number): string | null {
  if (startedByVisitor < limit) return null;
  return `You have reached the limit of ${limit} new ${limit === 1 ? "video" : "videos"} a day. Try again tomorrow.`;
}

// Checks the limit for this visitor against what they have started in the last day.
export async function refusalToStart(requester: string | null): Promise<string | null> {
  if (!requester) return null;
  const since = new Date(Date.now() - DAY_MS);
  const [mine] = await db
    .select({ n: count() })
    .from(analyses)
    .where(and(eq(analyses.requester, requester), gt(analyses.createdAt, since)));
  return refusalFor(Number(mine?.n ?? 0), config.VISITOR_DAILY_LIMIT);
}
