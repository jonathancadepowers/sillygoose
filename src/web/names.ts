import { and, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { analysisItems, defaultHidden, entities, type EntityKind } from "../db/schema.js";
import { findOrCreateEntity } from "../analysis/identity.js";

// Names and nicknames, for /admin/names.
//
// Every tool and term the site has met is an entity: a name as some video
// gave it. When two entities are the same thing, one points at the other
// (same_as): the one pointed at is "the thing", and its name is the name
// every analysis shows; the ones pointing at it are its nicknames. The
// analysis pipeline makes these links itself where it is sure (see
// src/analysis/identity.ts). Here an administrator makes and unmakes them by
// hand: "GPT 6.2 Soul" is a nickname of "GPT 6.2 Sol", and Sol is shown.
//
// Whatever is set here is marked as compared, so the pipeline's own matching
// leaves it alone.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAMED: EntityKind[] = ["tool", "term"];
const tidy = (name: string): string => name.trim().replace(/\s+/g, " ").slice(0, 120);

export type Thing = { id: string; kind: EntityKind; name: string; nicknames: { id: string; name: string }[]; mentions: number };

// The things with these ids, each with its nicknames and how many insights are about it.
async function thingsOf(ids: string[]): Promise<Thing[]> {
  if (!ids.length) return [];
  const rows = await db.select({ id: entities.id, kind: entities.kind, name: entities.name }).from(entities).where(inArray(entities.id, ids));
  const nicks = await db.select({ id: entities.id, name: entities.name, of: entities.sameAs }).from(entities).where(inArray(entities.sameAs, ids)).orderBy(entities.name);
  const counts = await db
    .select({ id: sql<string>`coalesce(${entities.sameAs}, ${entities.id})`, n: sql<number>`count(*)::int` })
    .from(analysisItems)
    .innerJoin(entities, eq(entities.id, analysisItems.entityId))
    .where(or(inArray(entities.id, ids), inArray(entities.sameAs, ids)))
    .groupBy(sql`coalesce(${entities.sameAs}, ${entities.id})`);
  const countOf = new Map(counts.map((c) => [c.id, c.n]));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [{ ...r, nicknames: nicks.filter((n) => n.of === id).map(({ id, name }) => ({ id, name })), mentions: countOf.get(id) ?? 0 }] : [];
  });
}

// The list: with words, the things one of whose names contains them; with
// none, the things most insights are about.
export async function listThings(q: string, most = 100): Promise<Thing[]> {
  const words = q.trim().slice(0, 80);
  const thing = sql<string>`coalesce(${entities.sameAs}, ${entities.id})`;
  if (words) {
    const pattern = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    const rows = await db.select({ id: thing }).from(entities).where(and(ilike(entities.name, pattern), inArray(entities.kind, NAMED))).limit(most * 3);
    const found = await thingsOf([...new Set(rows.map((r) => r.id))].slice(0, most));
    return found.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
  }
  const rows = await db
    .select({ id: thing, n: sql<number>`count(${analysisItems.id})::int` })
    .from(entities)
    .leftJoin(analysisItems, eq(analysisItems.entityId, entities.id))
    .where(inArray(entities.kind, NAMED))
    .groupBy(thing)
    .orderBy(sql`count(${analysisItems.id}) desc`, thing)
    .limit(most);
  return thingsOf(rows.map((r) => r.id));
}

// One thing, by its id or the id of one of its nicknames.
export async function loadThing(id: string): Promise<Thing | null> {
  if (!UUID.test(id)) return null;
  const entity = await db.query.entities.findFirst({ where: and(eq(entities.id, id), inArray(entities.kind, NAMED)), columns: { id: true, sameAs: true } });
  if (!entity) return null;
  return (await thingsOf([entity.sameAs ?? entity.id]))[0] ?? null;
}

// Everything that is `from` (itself and its nicknames) becomes a nickname of
// `to`, and a place on the default hide list moves with it.
async function pointAt(from: string[], to: string): Promise<void> {
  const olds = from.filter((id) => id !== to);
  if (!olds.length) return;
  const now = new Date();
  await db
    .update(entities)
    .set({ sameAs: to, matchedAt: now, updatedAt: now })
    .where(and(or(inArray(entities.id, olds), inArray(entities.sameAs, olds)), sql`${entities.id} <> ${to}`));
  const listed = await db.select({ id: defaultHidden.entityId }).from(defaultHidden).where(inArray(defaultHidden.entityId, olds));
  if (listed.length) {
    await db.insert(defaultHidden).values({ entityId: to }).onConflictDoNothing();
    await db.delete(defaultHidden).where(inArray(defaultHidden.entityId, olds));
  }
}

// Changes the name a thing is shown by. The name it had becomes a nickname.
// If that name already belongs to another thing, the two become one.
// Answers with the thing's id (which changes), or null.
export async function renameThing(id: string, name: string): Promise<string | null> {
  const thing = await loadThing(id);
  const clean = tidy(name);
  if (!thing || !clean) return null;
  const now = new Date();
  const target = await findOrCreateEntity(thing.kind, clean);
  if (target.id !== thing.id) {
    const was = await db.query.entities.findFirst({ where: eq(entities.id, thing.id), columns: { embedding: true } });
    const olds = [thing.id, ...(target.sameAs ? [target.sameAs] : [])];
    await db.update(entities).set({ sameAs: null, embedding: target.embedding ?? was?.embedding ?? null, matchedAt: now, updatedAt: now }).where(eq(entities.id, target.id));
    await pointAt(olds, target.id);
  }
  // The spelling as typed (the same name may differ in its capitals).
  await db.update(entities).set({ name: clean, matchedAt: now, updatedAt: now }).where(eq(entities.id, target.id));
  return target.id;
}

// Another name for a thing. One that is a thing of its own, or a nickname of
// something else, moves here, with any nicknames it has.
export async function addNickname(id: string, name: string): Promise<boolean> {
  const thing = await loadThing(id);
  const clean = tidy(name);
  if (!thing || !clean) return false;
  const nick = await findOrCreateEntity(thing.kind, clean);
  if (nick.id === thing.id) return false;
  await pointAt([nick.id], thing.id);
  return true;
}

// No longer a nickname: a thing of its own again.
export async function removeNickname(nickId: string): Promise<string | null> {
  if (!UUID.test(nickId)) return null;
  const nick = await db.query.entities.findFirst({ where: eq(entities.id, nickId), columns: { id: true, sameAs: true } });
  if (!nick?.sameAs) return null;
  const now = new Date();
  await db.update(entities).set({ sameAs: null, matchedAt: now, updatedAt: now }).where(eq(entities.id, nick.id));
  return nick.sameAs;
}

// The nickname becomes the name shown; the name shown becomes a nickname.
export async function showNickname(nickId: string): Promise<string | null> {
  if (!UUID.test(nickId)) return null;
  const nick = await db.query.entities.findFirst({ where: eq(entities.id, nickId), columns: { id: true, name: true, sameAs: true } });
  return nick?.sameAs ? renameThing(nick.sameAs, nick.name) : null;
}

// A thing the site has not met yet, so its names can be set before a video mentions it.
export async function createThing(kind: EntityKind, name: string): Promise<string | null> {
  const clean = tidy(name);
  if (!clean || !NAMED.includes(kind)) return null;
  const entity = await findOrCreateEntity(kind, clean);
  return entity.sameAs ?? entity.id;
}

// Forgets a thing and its nicknames. Insights about it stay on their pages
// under the name their video gave; hides of it go.
export async function deleteThing(id: string): Promise<boolean> {
  const thing = await loadThing(id);
  if (!thing) return false;
  await db.delete(entities).where(or(eq(entities.id, thing.id), and(eq(entities.sameAs, thing.id), isNull(entities.link))));
  await db.update(entities).set({ sameAs: null }).where(eq(entities.sameAs, thing.id));
  return true;
}
