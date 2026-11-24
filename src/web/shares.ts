import { randomInt } from "node:crypto";
import { and, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, shareMoments, shares, sources, users, type ItemSection } from "../db/schema.js";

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

export type ShareResult = { path: string } | { needName: true; suggest: string } | { error: string; status: 400 | 404 | 429 };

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

export type Moment = { position: number; itemId: string | null; section: ItemSection; title: string; description: string; seconds: number };

// The three insights picked for a video share: exactly three different
// ones, all from the same video, put in the video's order. Null: not that.
async function pickThree(raw: unknown): Promise<{ sourceId: string; rows: { id: string; section: ItemSection; name: string; novice: string; seconds: number }[] } | null> {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const ids = [...new Set(raw.map(String))];
  if (ids.length !== 3 || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) return null;
  const rows = await db
    .select({ id: analysisItems.id, section: analysisItems.section, name: analysisItems.name, novice: analysisItems.novice, seconds: analysisItems.timestampSeconds, sourceId: analyses.sourceId })
    .from(analysisItems)
    .innerJoin(analyses, eq(analyses.id, analysisItems.analysisId))
    .where(inArray(analysisItems.id, ids));
  if (rows.length !== 3 || new Set(rows.map((r) => r.sourceId)).size !== 1) return null;
  rows.sort((a, b) => a.seconds - b.seconds);
  return { sourceId: rows[0]!.sourceId, rows };
}

const momentRows = (shareId: string, rows: { id: string; section: ItemSection; name: string; novice: string; seconds: number }[]) =>
  rows.map((r, i) => ({ shareId, position: i + 1, itemId: r.id, section: r.section, title: r.name, description: r.novice, seconds: r.seconds }));

// Shares a whole video with three moments picked from it, or finds the share
// of the same three already made.
export async function shareVideo(userId: string, displayName: string | null | undefined, items: unknown): Promise<ShareResult> {
  const picked = await pickThree(items);
  if (!picked) return { error: "Pick exactly three moments from this video.", status: 400 };
  const mine = await db
    .select({ id: shares.id, publicId: shares.publicId })
    .from(shares)
    .where(and(eq(shares.userId, userId), eq(shares.kind, "video"), eq(shares.sourceId, picked.sourceId)));
  for (const s of mine) {
    const have = await db.select({ itemId: shareMoments.itemId }).from(shareMoments).where(eq(shareMoments.shareId, s.id));
    const set = new Set(have.map((h) => h.itemId));
    if (picked.rows.every((r) => set.has(r.id))) return { path: `/s/${s.publicId}` };
  }
  if (!displayName) return { needName: true, suggest: madeUpName() };
  const [made24] = await db.select({ n: count() }).from(shares).where(and(eq(shares.userId, userId), gt(shares.createdAt, new Date(Date.now() - 24 * 3600 * 1000))));
  if ((made24?.n ?? 0) >= SHARES_PER_DAY) return { error: `That's ${SHARES_PER_DAY} shares in a day. Try again tomorrow.`, status: 429 };
  const first = picked.rows[0]!;
  const path = await db.transaction(async (tx) => {
    const [made] = await tx
      .insert(shares)
      .values({ kind: "video", userId, sourceId: picked.sourceId, section: first.section, title: first.name, description: first.novice, seconds: 0 })
      .returning({ id: shares.id, publicId: shares.publicId });
    await tx.insert(shareMoments).values(momentRows(made!.id, picked.rows));
    return `/s/${made!.publicId}`;
  });
  return { path };
}

// The sharer swaps moments: the share takes the three given, from the same video.
export async function setMoments(share: Share, items: unknown): Promise<boolean> {
  const picked = await pickThree(items);
  if (!picked || picked.sourceId !== share.sourceId || share.kind !== "video") return false;
  await db.transaction(async (tx) => {
    await tx.delete(shareMoments).where(eq(shareMoments.shareId, share.id));
    await tx.insert(shareMoments).values(momentRows(share.id, picked.rows));
    await tx.update(shares).set({ updatedAt: new Date() }).where(eq(shares.id, share.id));
  });
  return true;
}

export type Share = {
  id: string;
  kind: "insight" | "video";
  moments: Moment[]; // a video share's three, in the video's order; none for an insight
  sourceId: string;
  publicId: string;
  userId: string;
  sharer: string;
  section: ItemSection;
  title: string;
  description: string;
  seconds: number;
  startSeconds: number | null;
  intro: string | null;
  note: string | null;
  createdAt: Date;
  video: { publicId: string; externalId: string; kind: string; url: string; title: string | null; channel: string | null; embeddable: boolean | null; duration: number | null };
};

export async function loadShare(publicId: string): Promise<Share | null> {
  if (!/^[a-z0-9]{4,16}$/.test(publicId)) return null;
  const [row] = await db
    .select({
      id: shares.id,
      kind: shares.kind,
      sourceId: shares.sourceId,
      publicId: shares.publicId,
      userId: shares.userId,
      sharer: users.displayName,
      section: shares.section,
      title: shares.title,
      description: shares.description,
      seconds: shares.seconds,
      startSeconds: shares.startSeconds,
      intro: shares.intro,
      note: shares.note,
      createdAt: shares.createdAt,
      vPublicId: sources.publicId,
      vExternalId: sources.externalId,
      vKind: sources.kind,
      vUrl: sources.url,
      vTitle: sources.title,
      vChannel: sources.channelName,
      vEmbeddable: sources.embeddable,
      vDuration: sources.durationSeconds,
    })
    .from(shares)
    .innerJoin(users, eq(users.id, shares.userId))
    .innerJoin(sources, eq(sources.id, shares.sourceId))
    .where(eq(shares.publicId, publicId));
  if (!row) return null;
  const moments =
    row.kind === "video"
      ? await db
          .select({ position: shareMoments.position, itemId: shareMoments.itemId, section: shareMoments.section, title: shareMoments.title, description: shareMoments.description, seconds: shareMoments.seconds })
          .from(shareMoments)
          .where(eq(shareMoments.shareId, row.id))
          .orderBy(shareMoments.position)
      : [];
  return {
    id: row.id,
    kind: row.kind,
    moments,
    sourceId: row.sourceId,
    publicId: row.publicId,
    userId: row.userId,
    sharer: row.sharer ?? "Someone",
    section: row.section,
    title: row.title,
    description: row.description,
    seconds: row.seconds,
    startSeconds: row.startSeconds,
    intro: row.intro,
    note: row.note,
    createdAt: row.createdAt,
    video: { publicId: row.vPublicId, externalId: row.vExternalId, kind: row.vKind, url: row.vUrl, title: row.vTitle, channel: row.vChannel, embeddable: row.vEmbeddable, duration: row.vDuration },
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

// The words after the sharer's name, for this one share: one line, at most
// 300 characters. Empty, or the usual line: back to the usual line.
export const INTRO_MAX = 300;
export async function setIntro(share: Share, raw: unknown, usual: string): Promise<string | null | undefined> {
  if (typeof raw !== "string") return undefined;
  const text = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (text.length > INTRO_MAX) return undefined;
  const intro = text && text !== usual ? text : null;
  await db.update(shares).set({ intro, updatedAt: new Date() }).where(eq(shares.id, share.id));
  return intro;
}

// Where the video starts, as the sharer sets it: whole seconds, within the video.
export async function setStart(share: Share, raw: unknown): Promise<number | undefined> {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return undefined;
  const top = share.video.duration ? Math.max(0, share.video.duration - 1) : 24 * 3600;
  const start = Math.min(top, Math.max(0, Math.round(n)));
  await db.update(shares).set({ startSeconds: start, updatedAt: new Date() }).where(eq(shares.id, share.id));
  return start;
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

// How many tools, terms and tips the video's latest finished analysis has,
// leaving out what is hidden for everyone: what its page shows a visitor.
export async function insightCounts(sourceId: string): Promise<Record<ItemSection, number>> {
  const rows = await db.execute(sql`
    select i.section, count(*)::int as n
    from analysis_items i
    left join entities e on e.id = i.entity_id
    where i.analysis_id = (
      select a.id from analyses a where a.source_id = ${sourceId} and a.status = 'complete' order by a.created_at desc limit 1
    )
    and not exists (
      select 1 from default_hidden d where d.active and d.entity_id = coalesce(e.same_as, e.id)
    )
    group by i.section`);
  const counts: Record<ItemSection, number> = { tool: 0, term: 0, argument: 0 };
  for (const r of (rows.rows ?? rows) as { section: ItemSection; n: number }[]) counts[r.section] = Number(r.n);
  return counts;
}

// Everything someone has shared, the latest first: their Notebook's Shared tab.
export type MyShare = { publicId: string; kind: "insight" | "video"; title: string; section: ItemSection; at: Date; views: number; note: string | null; video: string | null; channel: string | null };
export async function loadMyShares(userId: string): Promise<MyShare[]> {
  return db
    .select({ publicId: shares.publicId, kind: shares.kind, title: shares.title, section: shares.section, at: shares.createdAt, views: shares.views, note: shares.note, video: sources.title, channel: sources.channelName })
    .from(shares)
    .innerJoin(sources, eq(sources.id, shares.sourceId))
    .where(eq(shares.userId, userId))
    .orderBy(desc(shares.createdAt))
    .limit(1500);
}
