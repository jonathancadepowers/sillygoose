import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analyses, analysisItems, entities, hiddenEntities, itemMarks, sources, sourceViews, type EntityKind, type ItemMarkKind, type ItemSection } from "../db/schema.js";
import { canonicalId, findOrCreateEntity } from "../analysis/identity.js";
import { loadMyShares, type MyShare } from "./shares.js";
import { heartsOn } from "./profile.js";

// A signed-in person's Notebook: the insights they have pinned,
// the videos they have opened, and the insights whose moment in the video
// they have played. Everything here belongs to one account and is shown to
// nobody else.

// Which of some insights a person has pinned, and which (and whether the
// video, given its source) they have hearted for their public profile.
export type Marks = { pin: Set<string>; heart: Set<string>; video: boolean };

export async function marksOn(userId: string, itemIds: string[], sourceId: string | null = null): Promise<Marks> {
  const hearts = await heartsOn(userId, itemIds, sourceId);
  const marks: Marks = { pin: new Set(), heart: hearts.items, video: hearts.video };
  if (itemIds.length === 0) return marks;
  const rows = await db
    .select({ itemId: itemMarks.itemId, kind: itemMarks.kind })
    .from(itemMarks)
    .where(and(eq(itemMarks.userId, userId), inArray(itemMarks.itemId, itemIds), eq(itemMarks.kind, "pin")));
  for (const r of rows) marks.pin.add(r.itemId);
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

// Hiding. A person hides a thing, not a row: the insight's entity, or the
// older entity it was judged another name for. From then on every insight
// about that thing is left off their pages, whatever a video calls it.

// The things a person has hidden.
export async function hiddenThings(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ id: sql<string>`coalesce(${entities.sameAs}, ${entities.id})` })
    .from(hiddenEntities)
    .innerJoin(entities, eq(entities.id, hiddenEntities.entityId))
    .where(eq(hiddenEntities.userId, userId));
  return new Set(rows.map((r) => r.id));
}

// Hides, or shows again, the thing an insight is about. Answers with that
// thing's id, or null when there is no such insight.
export async function setHidden(userId: string, itemId: string, on: boolean): Promise<string | null> {
  if (!UUID.test(itemId)) return null;
  const item = await db.query.analysisItems.findFirst({ where: eq(analysisItems.id, itemId), columns: { id: true, section: true, name: true, novice: true, entityId: true } });
  if (!item) return null;
  let entity = item.entityId ? await db.query.entities.findFirst({ where: eq(entities.id, item.entityId), columns: { id: true, sameAs: true } }) : null;
  if (!entity) {
    // An insight from before identities, not yet tied to its thing.
    entity = await findOrCreateEntity(item.section, item.name, item.novice);
    await db.update(analysisItems).set({ entityId: entity.id }).where(eq(analysisItems.id, item.id));
  }
  const thing = canonicalId(entity);
  if (on) await db.insert(hiddenEntities).values({ userId, entityId: thing, itemId: item.id }).onConflictDoNothing();
  else await unhide(userId, thing);
  return thing;
}

// Shows a hidden thing again, by the thing itself (the Notebook's list).
export async function unhide(userId: string, entityId: string): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  // Whichever name of the thing the hide was recorded under.
  const names = await db.select({ id: entities.id }).from(entities).where(sql`${entities.id} = ${entityId} or ${entities.sameAs} = ${entityId}`);
  if (names.length) await db.delete(hiddenEntities).where(and(eq(hiddenEntities.userId, userId), inArray(hiddenEntities.entityId, names.map((n) => n.id))));
  return true;
}

// One hidden thing in a Notebook: what it is, the other names it goes by,
// and the video it was hidden in (null if that analysis has since gone).
export type NoteHidden = {
  entityId: string;
  kind: EntityKind;
  name: string;
  about: string | null;
  names: string[];
  at: Date;
  source: { publicId: string; title: string | null } | null;
};

async function loadHidden(userId: string): Promise<NoteHidden[]> {
  const rows = await db
    .select({
      entityId: sql<string>`coalesce(${entities.sameAs}, ${entities.id})`,
      kind: entities.kind,
      name: entities.name,
      about: entities.about,
      at: hiddenEntities.createdAt,
      itemName: analysisItems.name,
      publicId: sources.publicId,
      title: sources.title,
    })
    .from(hiddenEntities)
    .innerJoin(entities, eq(entities.id, hiddenEntities.entityId))
    .leftJoin(analysisItems, eq(analysisItems.id, hiddenEntities.itemId))
    .leftJoin(analyses, eq(analyses.id, analysisItems.analysisId))
    .leftJoin(sources, eq(sources.id, analyses.sourceId))
    .where(eq(hiddenEntities.userId, userId))
    .orderBy(desc(hiddenEntities.createdAt))
    .limit(MOST);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.entityId);
  const others = await db.select({ of: entities.sameAs, id: entities.id, name: entities.name }).from(entities).where(sql`${entities.sameAs} in ${ids} or ${entities.id} in ${ids}`);
  return rows.map((r) => {
    // Shown under the name the person saw when they hid it.
    const name = r.itemName ?? r.name;
    const names = [...new Set(others.filter((o) => o.of === r.entityId || o.id === r.entityId).map((o) => o.name))].filter((n) => n.toLowerCase() !== name.toLowerCase());
    return { entityId: r.entityId, kind: r.kind, name, about: r.about, names, at: r.at, source: r.publicId ? { publicId: r.publicId, title: r.title } : null };
  });
}

// Notes that a person opened a video's page.
export async function recordView(userId: string, sourceId: string): Promise<void> {
  const now = new Date();
  await db
    .insert(sourceViews)
    .values({ userId, sourceId, createdAt: now, lastAt: now })
    .onConflictDoUpdate({ target: [sourceViews.userId, sourceViews.sourceId], set: { lastAt: now } });
}

// One insight in a Notebook, whatever was done with it: when it was
// pinned and played (null: it was not), and the later of those.
export type NoteItem = {
  id: string;
  section: ItemSection;
  name: string;
  novice: string;
  context: string | null;
  seconds: number;
  at: Date;
  times: { pin: Date | null; played: Date | null };
  source: { publicId: string; kind: string; externalId: string; url: string; title: string | null };
};
export type NoteVideo = { publicId: string; title: string | null; channel: string | null; durationSeconds: number | null; at: Date };
export type Notebook = { items: NoteItem[]; videos: NoteVideo[]; hidden: NoteHidden[]; shares: MyShare[] };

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
        times: { pin: null, played: null },
        source: { publicId: r.publicId, kind: r.sourceKind, externalId: r.externalId, url: r.url, title: r.title },
      };
      byId.set(r.id, item);
    }
    // (A row of a kind since retired, should one remain, is passed over.)
    if (r.kind === "pin" || r.kind === "played") item.times[r.kind] = r.at;
  }
  const videos = await db
    .select({ publicId: sources.publicId, title: sources.title, channel: sources.channelName, durationSeconds: sources.durationSeconds, at: sourceViews.lastAt })
    .from(sourceViews)
    .innerJoin(sources, eq(sources.id, sourceViews.sourceId))
    .where(eq(sourceViews.userId, userId))
    .orderBy(desc(sourceViews.lastAt))
    .limit(MOST);
  return { items: Array.from(byId.values()), videos, hidden: await loadHidden(userId), shares: await loadMyShares(userId) };
}
