import { randomInt } from "node:crypto";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, profileItems, sources, users, type ItemSection } from "../db/schema.js";
import { cleanName, cleanNote, madeUpName } from "./shares.js";

// A person's public profile (/@<handle>): the insights and the whole videos
// they have hearted, each with their optional comment, and a line about
// themselves. Everything hearted is public. The address is a handle of its
// own, never the account's username (which is the email address): it is made
// from their name the first time they heart something, and they can change it.

export const BIO_MAX = 160;
export const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const profilePath = (handle: string): string => `/@${handle}`;

// A name made into an address: lower case, letters and digits, single dashes.
export function handleFrom(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/, "");
  return base.length >= 2 ? base : "goose";
}

// A handle as typed: what it would be, or null if it cannot be one.
export function cleanHandle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const h = raw.trim().replace(/^@/, "").toLowerCase();
  return HANDLE.test(h) ? h : null;
}

// A bio as typed: one line, at most 160 characters. Empty means none.
export function cleanBio(raw: unknown): string | null | undefined {
  if (raw == null) return null;
  if (typeof raw !== "string") return undefined;
  const bio = raw.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (bio.length > BIO_MAX) return undefined;
  return bio || null;
}

async function handleFree(handle: string, userId: string): Promise<boolean> {
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.handle, handle));
  return !taken || taken.id === userId;
}

// The person's name and handle, made the first time they are needed.
export async function ensureProfile(userId: string): Promise<{ name: string; handle: string }> {
  const [u] = await db.select({ name: users.displayName, handle: users.handle }).from(users).where(eq(users.id, userId));
  if (!u) throw new Error("no such user");
  const name = u.name ?? madeUpName();
  if (u.name && u.handle) return { name, handle: u.handle };
  let handle = u.handle;
  if (!handle) {
    const base = handleFrom(name);
    for (let n = 1; n < 50 && !handle; n++) {
      const tryIt = n === 1 ? base : `${base}-${n === 49 ? randomInt(1000, 100000) : n}`;
      if (await handleFree(tryIt, userId)) handle = tryIt;
    }
    handle ??= `goose-${randomInt(100000, 1000000)}`;
  }
  await db.update(users).set({ displayName: name, handle }).where(eq(users.id, userId));
  return { name, handle };
}

export async function profileCount(userId: string): Promise<number> {
  const [r] = await db.select({ n: count() }).from(profileItems).where(eq(profileItems.userId, userId));
  return r?.n ?? 0;
}

export type HeartWhat = { kind: "insight"; item: string } | { kind: "video"; source: string };
export type HeartResult = { on: boolean; profile: string; count: number; note: string | null; id: string | null } | null;

// Hearts (or unhearts) an insight or a video for someone. `note`: when putting
// back something just taken off (Undo), the comment it had. Null: no such thing.
export async function setHeart(userId: string, what: HeartWhat, on: boolean, note?: unknown): Promise<HeartResult> {
  let sourceId: string;
  let itemId: string | null = null;
  if (what.kind === "insight") {
    if (!UUID.test(what.item)) return null;
    const [item] = await db.select({ sourceId: analyses.sourceId }).from(analysisItems).innerJoin(analyses, eq(analyses.id, analysisItems.analysisId)).where(eq(analysisItems.id, what.item));
    if (!item) return null;
    sourceId = item.sourceId;
    itemId = what.item;
  } else {
    if (!UUID.test(what.source)) return null;
    const [src] = await db.select({ id: sources.id }).from(sources).where(eq(sources.id, what.source));
    if (!src) return null;
    sourceId = src.id;
  }
  const { handle } = await ensureProfile(userId);
  const mine = and(eq(profileItems.userId, userId), eq(profileItems.kind, what.kind), itemId ? eq(profileItems.itemId, itemId) : eq(profileItems.sourceId, sourceId));
  let kept: string | null = null;
  let id: string | null = null;
  if (on) {
    const clean = cleanNote(note);
    await db
      .insert(profileItems)
      .values({ userId, kind: what.kind, itemId, sourceId, note: typeof clean === "string" ? clean : null })
      .onConflictDoNothing();
    id = (await db.select({ id: profileItems.id }).from(profileItems).where(mine))[0]?.id ?? null;
  } else {
    const gone = await db.delete(profileItems).where(mine).returning({ note: profileItems.note });
    kept = gone[0]?.note ?? null;
  }
  return { on, profile: profilePath(handle), count: await profileCount(userId), note: kept, id };
}

// Takes one of their hearted things off by its own id (the profile's Unshare).
// Answers what Undo needs to put it back, or null: no such thing of theirs.
export async function removeHeart(userId: string, id: string): Promise<{ note: string | null; restore: HeartWhat } | null> {
  if (!UUID.test(id)) return null;
  const [gone] = await db
    .delete(profileItems)
    .where(and(eq(profileItems.id, id), eq(profileItems.userId, userId)))
    .returning({ kind: profileItems.kind, itemId: profileItems.itemId, sourceId: profileItems.sourceId, note: profileItems.note });
  if (!gone) return null;
  const restore: HeartWhat = gone.kind === "insight" && gone.itemId ? { kind: "insight", item: gone.itemId } : { kind: "video", source: gone.sourceId };
  return { note: gone.note, restore };
}

// The comment under one of their hearted things. Undefined: too long; null: no such thing of theirs.
export async function setHeartNote(userId: string, id: string, raw: unknown): Promise<{ note: string | null } | null | undefined> {
  if (!UUID.test(id)) return null;
  const note = cleanNote(raw);
  if (note === undefined) return undefined;
  const done = await db.update(profileItems).set({ note }).where(and(eq(profileItems.id, id), eq(profileItems.userId, userId))).returning({ id: profileItems.id });
  return done.length ? { note } : null;
}

// Their name, handle and bio, from the profile's edit box. Answers what is wrong, or the saved values.
export async function updateProfile(userId: string, body: { name?: unknown; handle?: unknown; bio?: unknown }): Promise<{ error: string } | { name: string; handle: string; bio: string | null }> {
  const name = cleanName(body.name);
  if (!name) return { error: "Your name: use 2 to 40 characters, and no email address or link." };
  const handle = cleanHandle(body.handle);
  if (!handle) return { error: "Your address: use 2 to 30 lower-case letters, numbers or dashes." };
  const bio = cleanBio(body.bio);
  if (bio === undefined) return { error: `Keep the line about you to ${BIO_MAX} characters.` };
  if (!(await handleFree(handle, userId))) return { error: `sillygoose.tv/@${handle} is taken. Try another.` };
  try {
    await db.update(users).set({ displayName: name, handle, bio }).where(eq(users.id, userId));
  } catch {
    return { error: `sillygoose.tv/@${handle} is taken. Try another.` };
  }
  return { name, handle, bio };
}

// Which of a page's insights, and whether its video, a person has hearted.
export async function heartsOn(userId: string, itemIds: string[], sourceId: string | null): Promise<{ items: Set<string>; video: boolean }> {
  const items = new Set<string>();
  let video = false;
  const rows = await db
    .select({ kind: profileItems.kind, itemId: profileItems.itemId, sourceId: profileItems.sourceId })
    .from(profileItems)
    .where(and(eq(profileItems.userId, userId), sourceId ? eq(profileItems.sourceId, sourceId) : itemIds.length ? inArray(profileItems.itemId, itemIds) : sql`false`));
  for (const r of rows) {
    if (r.kind === "insight" && r.itemId) items.add(r.itemId);
    if (r.kind === "video" && r.sourceId === sourceId) video = true;
  }
  return { items, video };
}

export type ProfileVideo = { id: string; note: string | null; publicId: string; yt: string | null; title: string; channel: string | null; seconds: number | null };
// item: the insight's own id, for a link to its row on the video's page.
export type ProfileInsight = ProfileVideo & { item: string; section: ItemSection; name: string; novice: string; at: number };
export type Profile = {
  user: { id: string; name: string; handle: string; bio: string | null; joined: Date };
  videos: ProfileVideo[];
  insights: ProfileInsight[];
};

export async function loadProfile(handle: string): Promise<Profile | null> {
  const h = cleanHandle(handle);
  if (!h) return null;
  const [u] = await db.select({ id: users.id, name: users.displayName, handle: users.handle, bio: users.bio, joined: users.createdAt }).from(users).where(eq(users.handle, h));
  if (!u || !u.handle) return null;
  const rows = await db
    .select({
      id: profileItems.id,
      kind: profileItems.kind,
      note: profileItems.note,
      publicId: sources.publicId,
      sourceKind: sources.kind,
      externalId: sources.externalId,
      title: sources.title,
      channel: sources.channelName,
      seconds: sources.durationSeconds,
      item: analysisItems.id,
      section: analysisItems.section,
      name: analysisItems.name,
      novice: analysisItems.novice,
      at: analysisItems.timestampSeconds,
    })
    .from(profileItems)
    .innerJoin(sources, eq(sources.id, profileItems.sourceId))
    .leftJoin(analysisItems, eq(analysisItems.id, profileItems.itemId))
    .where(eq(profileItems.userId, u.id))
    .orderBy(desc(profileItems.createdAt));
  const videos: ProfileVideo[] = [];
  const insights: ProfileInsight[] = [];
  for (const r of rows) {
    const v = { id: r.id, note: r.note, publicId: r.publicId, yt: r.sourceKind === "youtube" ? r.externalId : null, title: r.title ?? "Untitled video", channel: r.channel, seconds: r.seconds };
    if (r.kind === "video") videos.push(v);
    else if (r.item && r.section && r.name) insights.push({ ...v, item: r.item, section: r.section, name: r.name, novice: r.novice ?? "", at: r.at ?? 0 });
  }
  return { user: { id: u.id, name: u.name ?? "A Silly Goose", handle: u.handle, bio: u.bio, joined: u.joined }, videos, insights };
}
