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

// Who is asking, as a key that cannot be turned back into an address: the
// visitor's IP, keyed-hashed. Behind Heroku's router the last entry of
// X-Forwarded-For is the address the router itself saw; earlier entries are
// whatever the client claimed. Null when there is no such header (local
// development), and then nothing is counted.
export function visitorKey(forwardedFor: string | undefined): string | null {
  const ip = forwardedFor?.split(",").pop()?.trim();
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
