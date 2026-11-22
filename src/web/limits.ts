import { createHmac } from "node:crypto";
import { and, count, eq, gt, isNotNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses } from "../db/schema.js";
import { config } from "../config.js";
import { isCloudflare, seenBy } from "./cloudflare.js";

// Anyone may send a link, and every new video costs money (a transcript, the
// model, web searches). Two limits keep that bounded, both counted over the
// last 24 hours:
//   - one visitor may start VISITOR_DAILY_LIMIT new analyses
//   - the whole site, everyone together, may start SITE_DAILY_LIMIT
// Only new work counts. Opening a video that has been analysed before is
// free and is never refused.
//
// A "visitor" is an IP address. That is rough (people behind one router share
// a count; someone who changes address gets a fresh one, which is what the
// site-wide limit is for) but needs no accounts and no cookies.

const DAY_MS = 24 * 60 * 60 * 1000;

// The visitor's address. Heroku's router records the address it saw. When
// that is one of Cloudflare's, the request came through Cloudflare, which
// names the real visitor in CF-Connecting-IP. That header is believed only
// then: sent straight to Heroku by anyone else, it is ignored.
export function visitorAddress(forwardedFor: string | undefined, cfConnectingIp?: string): string | null {
  const seen = seenBy(forwardedFor);
  if (!seen) return null;
  const named = cfConnectingIp?.trim();
  return named && isCloudflare(seen) ? named : seen;
}

// Who is asking, as a key that cannot be turned back into an address: the
// visitor's IP, keyed-hashed. Null when the address is not known (local
// development), and then only the site-wide limit applies.
export function visitorKey(forwardedFor: string | undefined, cfConnectingIp?: string): string | null {
  const ip = visitorAddress(forwardedFor, cfConnectingIp);
  if (!ip) return null;
  // Keyed with a secret the server already has, so the hashes cannot be
  // reversed by trying every address.
  return createHmac("sha256", config.DATABASE_URL).update(ip).digest("hex").slice(0, 32);
}

// Why a new analysis may not be started, in words for the visitor; null when it may.
export function refusalFor(started: { byVisitor: number; bySite: number }, limits: { visitor: number; site: number }): string | null {
  if (started.bySite >= limits.site) return "Silly Goose has taken on all the new videos it can for today. Try again tomorrow.";
  if (started.byVisitor >= limits.visitor) {
    return `You have reached the limit of ${limits.visitor} new ${limits.visitor === 1 ? "video" : "videos"} a day. Try again tomorrow.`;
  }
  return null;
}

// Checks both limits against what has been started in the last day.
export async function refusalToStart(requester: string | null): Promise<string | null> {
  const since = new Date(Date.now() - DAY_MS);
  // The site-wide count is of what visitors started. What the site starts itself (a rerun, a
  // followed channel's new video) carries no requester and is not theirs to be refused for.
  const [site] = await db.select({ n: count() }).from(analyses).where(and(gt(analyses.createdAt, since), isNotNull(analyses.requester)));
  const [mine] = requester
    ? await db
        .select({ n: count() })
        .from(analyses)
        .where(and(eq(analyses.requester, requester), gt(analyses.createdAt, since)))
    : [{ n: 0 }];
  return refusalFor({ byVisitor: Number(mine?.n ?? 0), bySite: Number(site?.n ?? 0) }, { visitor: config.VISITOR_DAILY_LIMIT, site: config.SITE_DAILY_LIMIT });
}
