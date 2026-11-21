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

// One insight in a Notebook, whatever was done with it: when it was loved,
// pinned and played (null: it was not), and the latest of those.
export type NoteItem = {
  id: string;
  section: ItemSection;
  name: string;
  novice: string;
  context: string | null;
  seconds: number;
  at: Date;
  times: { love: Date | null; pin: Date | null; played: Date | null };
  source: { publicId: string; kind: string; externalId: string; url: string; title: string | null };
};
export type NoteVideo = { publicId: string; title: string | null; channel: string | null; durationSeconds: number | null; at: Date };
export type Notebook = { items: NoteItem[]; videos: NoteVideo[] };

const MOST = 1500; // marks, and videos; far more than anyone has yet

// Every insight the person has done something with, the latest first, and
// every video they have opened, the latest first.
export async function loadNotebook(userId: string): Promise<Notebook> {
  const rows = await db
    .select({
      kind: itemMarks.kind,
      at: itemMarks.createdAt,
      id: analysisItems.id,
      section: analysisItems.section,
      name: analysisItems.name,
      novice: analysisItems.novice,
      context: analysisItems.context,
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
    .limit(MOST);
  // The rows come latest first, so an insight's first row carries its latest time.
  const byId = new Map<string, NoteItem>();
  for (const r of rows) {
    let item = byId.get(r.id);
    if (!item) {
      item = {
        id: r.id,
        section: r.section,
        name: r.name,
        novice: r.novice,
        context: r.context,
        seconds: r.seconds,
        at: r.at,
        times: { love: null, pin: null, played: null },
        source: { publicId: r.publicId, kind: r.sourceKind, externalId: r.externalId, url: r.url, title: r.title },
      };
      byId.set(r.id, item);
    }
    item.times[r.kind] = r.at;
  }
  const videos = await db
    .select({ publicId: sources.publicId, title: sources.title, channel: sources.channelName, durationSeconds: sources.durationSeconds, at: sourceViews.lastAt })
    .from(sourceViews)
    .innerJoin(sources, eq(sources.id, sourceViews.sourceId))
    .where(eq(sourceViews.userId, userId))
    .orderBy(desc(sourceViews.lastAt))
    .limit(MOST);
  return { items: Array.from(byId.values()), videos };
}
