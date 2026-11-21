import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, itemMarks, sources, sourceViews, type ItemMarkKind, type ItemSection } from "../db/schema.js";

// A signed-in person's Notebook: the insights they have loved and pinned,
// the videos they have opened, and the insights whose moment in the video
// they have played. Everything here belongs to one account and is shown to
// nobody else.

// Which of some insights a person has loved and pinned.
export type Marks = { love: Set<string>; pin: Set<string> };

export async function marksOn(userId: string, itemIds: string[]): Promise<Marks> {
  const marks: Marks = { love: new Set(), pin: new Set() };
  if (itemIds.length === 0) return marks;
  const rows = await db
    .select({ itemId: itemMarks.itemId, kind: itemMarks.kind })
    .from(itemMarks)
    .where(and(eq(itemMarks.userId, userId), inArray(itemMarks.itemId, itemIds), inArray(itemMarks.kind, ["love", "pin"])));
  for (const r of rows) if (r.kind === "love" || r.kind === "pin") marks[r.kind].add(r.itemId);
  return marks;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sets or clears one mark. Playing a moment again moves it to the top of
// the list. Answers false when there is no such insight.
export async function setMark(userId: string, itemId: string, kind: ItemMarkKind, on: boolean): Promise<boolean> {
  if (!UUID.test(itemId)) return false;
  if (!on) {
    await db.delete(itemMarks).where(and(eq(itemMarks.userId, userId), eq(itemMarks.itemId, itemId), eq(itemMarks.kind, kind)));
    return true;
  }
  const item = await db.query.analysisItems.findFirst({ where: eq(analysisItems.id, itemId), columns: { id: true } });
  if (!item) return false;
  const now = new Date();
  const insert = db.insert(itemMarks).values({ userId, itemId, kind, createdAt: now });
  if (kind === "played") await insert.onConflictDoUpdate({ target: [itemMarks.userId, itemMarks.itemId, itemMarks.kind], set: { createdAt: now } });
  else await insert.onConflictDoNothing();
  return true;
}

// Notes that a person opened a video's page.
export async function recordView(userId: string, sourceId: string): Promise<void> {
  const now = new Date();
  await db
    .insert(sourceViews)
    .values({ userId, sourceId, createdAt: now, lastAt: now })
    .onConflictDoUpdate({ target: [sourceViews.userId, sourceViews.sourceId], set: { lastAt: now } });
}

export type NoteItem = {
  id: string;
  section: ItemSection;
  name: string;
  novice: string;
  seconds: number;
  at: Date; // when it was loved, pinned or played
  loved: boolean;
  pinned: boolean;
  source: { publicId: string; kind: string; externalId: string; url: string; title: string | null };
};
export type NoteVideo = { publicId: string; title: string | null; channel: string | null; durationSeconds: number | null; at: Date };
export type Notebook = { pinned: NoteItem[]; loved: NoteItem[]; played: NoteItem[]; videos: NoteVideo[] };

const MOST = 500; // of each list; far more than anyone has yet

export async function loadNotebook(userId: string): Promise<Notebook> {
  const rows = await db
    .select({
      kind: itemMarks.kind,
      at: itemMarks.createdAt,
      id: analysisItems.id,
      section: analysisItems.section,
      name: analysisItems.name,
      novice: analysisItems.novice,
      seconds: analysisItems.timestampSeconds,
      publicId: sources.publicId,
      sourceKind: sources.kind,
      externalId: sources.externalId,
      url: sources.url,
      title: sources.title,
    })
    .from(itemMarks)
    .innerJoin(analysisItems, eq(analysisItems.id, itemMarks.itemId))
    .innerJoin(analyses, eq(analyses.id, analysisItems.analysisId))
    .innerJoin(sources, eq(sources.id, analyses.sourceId))
    .where(eq(itemMarks.userId, userId))
    .orderBy(desc(itemMarks.createdAt))
    .limit(MOST * 3);
  const loved = new Set(rows.filter((r) => r.kind === "love").map((r) => r.id));
  const pinned = new Set(rows.filter((r) => r.kind === "pin").map((r) => r.id));
  const list = (kind: ItemMarkKind): NoteItem[] =>
    rows
      .filter((r) => r.kind === kind)
      .slice(0, MOST)
      .map((r) => ({
        id: r.id,
        section: r.section,
        name: r.name,
        novice: r.novice,
        seconds: r.seconds,
        at: r.at,
        loved: loved.has(r.id),
        pinned: pinned.has(r.id),
        source: { publicId: r.publicId, kind: r.sourceKind, externalId: r.externalId, url: r.url, title: r.title },
      }));
  const videos = await db
    .select({ publicId: sources.publicId, title: sources.title, channel: sources.channelName, durationSeconds: sources.durationSeconds, at: sourceViews.lastAt })
    .from(sourceViews)
    .innerJoin(sources, eq(sources.id, sourceViews.sourceId))
    .where(eq(sourceViews.userId, userId))
    .orderBy(desc(sourceViews.lastAt))
    .limit(MOST);
  return { pinned: list("pin"), loved: list("love"), played: list("played"), videos };
}
