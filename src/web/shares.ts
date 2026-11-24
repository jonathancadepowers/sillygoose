import { randomInt } from "node:crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, shares, sources, users, type ItemSection } from "../db/schema.js";

// Sharing an insight: a page of its own (/s/<id>) with the video at that
// moment, the insight, and an optional note. See the `shares` table.

// The names a sharer is shown by. Never the email address: the first time
// someone shares they are offered a made-up one, which they can keep or
// replace with their own.
const ADJECTIVES = ["Curious", "Clever", "Plucky", "Wandering", "Bold", "Quiet", "Sunny", "Nimble", "Merry", "Gentle", "Brave", "Witty", "Dapper", "Breezy", "Jolly", "Keen", "Lucky", "Mellow", "Spry", "Zesty"];
export function madeUpName(): string {
  return `${ADJECTIVES[randomInt(ADJECTIVES.length)]} Goose ${randomInt(1000, 10000)}`;
}

export const NAME_MAX = 40;
export const NOTE_MAX = 280;
export const SHARES_PER_DAY = 30;

// A name as typed, made fit to show: spaces tidied, 2 to 40 characters, and
// nothing that looks like an email address or a link. Null: not acceptable.
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > NAME_MAX) return null;
  if (/@|https?:|www\.|\.(com|net|org|io|tv)\b/i.test(name)) return null;
  return name;
}

// A note as typed: trimmed, at most 280 characters. Empty means no note.
export function cleanNote(raw: unknown): string | null | undefined {
  if (raw == null) return null;
  if (typeof raw !== "string") return undefined;
  const note = raw.normalize("NFC").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (note.length > NOTE_MAX) return undefined;
  return note || null;
}

export async function setDisplayName(userId: string, raw: unknown): Promise<string | null> {
  const name = cleanName(raw);
  if (!name) return null;
  await db.update(users).set({ displayName: name }).where(eq(users.id, userId));
  return name;
}

export type ShareResult = { path: string } | { needName: true; suggest: string } | { error: string; status: 404 | 429 };

// Shares an insight for someone, or finds the share they already made of it.
export async function shareItem(userId: string, displayName: string | null | undefined, itemId: string): Promise<ShareResult> {
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) return { error: "Not found.", status: 404 };
  const [had] = await db.select({ publicId: shares.publicId }).from(shares).where(and(eq(shares.userId, userId), eq(shares.itemId, itemId)));
  if (had) return { path: `/s/${had.publicId}` };
  if (!displayName) return { needName: true, suggest: madeUpName() };
  const [item] = await db
    .select({ id: analysisItems.id, section: analysisItems.section, name: analysisItems.name, novice: analysisItems.novice, seconds: analysisItems.timestampSeconds, sourceId: analyses.sourceId })
    .from(analysisItems)
    .innerJoin(analyses, eq(analyses.id, analysisItems.analysisId))
    .where(eq(analysisItems.id, itemId));
  if (!item) return { error: "Not found.", status: 404 };
  const [made24] = await db
    .select({ n: count() })
    .from(shares)
    .where(and(eq(shares.userId, userId), gt(shares.createdAt, new Date(Date.now() - 24 * 3600 * 1000))));
  if ((made24?.n ?? 0) >= SHARES_PER_DAY) return { error: `That's ${SHARES_PER_DAY} shares in a day. Try again tomorrow.`, status: 429 };
  const [made] = await db
    .insert(shares)
    .values({ userId, itemId: item.id, sourceId: item.sourceId, section: item.section, title: item.name, description: item.novice, seconds: item.seconds })
    .onConflictDoNothing()
    .returning({ publicId: shares.publicId });
  if (made) return { path: `/s/${made.publicId}` };
  // Two presses at once: the other one made it.
  const [again] = await db.select({ publicId: shares.publicId }).from(shares).where(and(eq(shares.userId, userId), eq(shares.itemId, itemId)));
  return again ? { path: `/s/${again.publicId}` } : { error: "Not found.", status: 404 };
}

export type Share = {
  id: string;
  publicId: string;
  userId: string;
  sharer: string;
  section: ItemSection;
  title: string;
  description: string;
  seconds: number;
  note: string | null;
  createdAt: Date;
  video: { publicId: string; externalId: string; kind: string; url: string; title: string | null; channel: string | null; embeddable: boolean | null };
};

export async function loadShare(publicId: string): Promise<Share | null> {
  if (!/^[a-z0-9]{4,16}$/.test(publicId)) return null;
  const [row] = await db
    .select({
      id: shares.id,
      publicId: shares.publicId,
      userId: shares.userId,
      sharer: users.displayName,
      section: shares.section,
      title: shares.title,
      description: shares.description,
      seconds: shares.seconds,
      note: shares.note,
      createdAt: shares.createdAt,
      vPublicId: sources.publicId,
      vExternalId: sources.externalId,
      vKind: sources.kind,
      vUrl: sources.url,
      vTitle: sources.title,
      vChannel: sources.channelName,
      vEmbeddable: sources.embeddable,
    })
    .from(shares)
    .innerJoin(users, eq(users.id, shares.userId))
    .innerJoin(sources, eq(sources.id, shares.sourceId))
    .where(eq(shares.publicId, publicId));
  if (!row) return null;
  return {
    id: row.id,
    publicId: row.publicId,
    userId: row.userId,
    sharer: row.sharer ?? "Someone",
    section: row.section,
    title: row.title,
    description: row.description,
    seconds: row.seconds,
    note: row.note,
    createdAt: row.createdAt,
    video: { publicId: row.vPublicId, externalId: row.vExternalId, kind: row.vKind, url: row.vUrl, title: row.vTitle, channel: row.vChannel, embeddable: row.vEmbeddable },
  };
}

// Counted for usage: an open by anyone but the sharer.
export async function countView(id: string): Promise<void> {
  await db.execute(sql`update shares set views = views + 1 where id = ${id}`);
}

export async function setNote(share: Share, raw: unknown): Promise<string | null | undefined> {
  const note = cleanNote(raw);
  if (note === undefined) return undefined;
  await db.update(shares).set({ note, updatedAt: new Date() }).where(eq(shares.id, share.id));
  return note;
}

export async function deleteShare(share: Share): Promise<void> {
  await db.delete(shares).where(eq(shares.id, share.id));
}

// "Tool", "Term", "Tip": the kind of insight, as its chip says it.
export const KIND_OF: Record<ItemSection, { word: string; color: string }> = {
  tool: { word: "Tool", color: "blue" },
  term: { word: "Term", color: "orange" },
  argument: { word: "Tip", color: "green" },
};
