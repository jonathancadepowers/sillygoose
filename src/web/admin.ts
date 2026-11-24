import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { defaultHidden, entities, hiddenEntities, users, type EntityKind } from "../db/schema.js";

// What /admin changes. For now one setting: the list of things hidden for
// everyone. Putting a thing on it hides it at once for every account there
// is, for whoever is not signed in, and for every account made afterwards.
// A person's own hides live in hidden_entities (see notebook.ts), and this
// list works by adding rows there, so a person can still show a thing again
// for themselves from their Notebook.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HIDEABLE: EntityKind[] = ["tool", "term", "argument"];

export type DefaultRow = { entityId: string; kind: EntityKind; name: string; names: string[]; active: boolean; pushedAt: Date | null; createdAt: Date; hiddenFor: number };
export type Defaults = { rows: DefaultRow[]; accounts: number };

// The list, the latest entry first, with how many accounts have each hidden now.
export async function loadDefaults(): Promise<Defaults> {
  const list = await db
    .select({ entityId: defaultHidden.entityId, kind: entities.kind, name: entities.name, active: defaultHidden.active, pushedAt: defaultHidden.pushedAt, createdAt: defaultHidden.createdAt })
    .from(defaultHidden)
    .innerJoin(entities, eq(entities.id, defaultHidden.entityId))
    .orderBy(desc(defaultHidden.createdAt), entities.name);
  const ids = list.map((r) => r.entityId);
  const others = ids.length ? await db.select({ of: entities.sameAs, name: entities.name }).from(entities).where(inArray(entities.sameAs, ids)) : [];
  const counts = ids.length ? await db.select({ entityId: hiddenEntities.entityId, n: sql<number>`count(*)::int` }).from(hiddenEntities).where(inArray(hiddenEntities.entityId, ids)).groupBy(hiddenEntities.entityId) : [];
  const countOf = new Map(counts.map((c) => [c.entityId, c.n]));
  const [{ n: accounts } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(users);
  return {
    rows: list.map((r) => ({ ...r, names: [...new Set(others.filter((o) => o.of === r.entityId).map((o) => o.name))], hiddenFor: countOf.get(r.entityId) ?? 0 })),
    accounts,
  };
}

// Things whose name contains the words, for adding to the list: only things
// in their own right (not another name for something), and not yet listed.
export type FoundThing = { id: string; kind: EntityKind; name: string; listed: boolean };
export async function findThings(q: string): Promise<FoundThing[]> {
  const words = q.trim().slice(0, 80);
  if (words.length < 2) return [];
  const pattern = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  // A match on another name of a thing finds the thing itself.
  const rows = await db
    .select({ id: sql<string>`coalesce(${entities.sameAs}, ${entities.id})` })
    .from(entities)
    .where(and(ilike(entities.name, pattern), inArray(entities.kind, HIDEABLE)))
    .limit(60);
  const ids = [...new Set(rows.map((r) => r.id))].slice(0, 20);
  if (!ids.length) return [];
  const things = await db.select({ id: entities.id, kind: entities.kind, name: entities.name }).from(entities).where(inArray(entities.id, ids)).orderBy(sql`length(${entities.name})`, entities.name);
  const listed = new Set((await db.select({ id: defaultHidden.entityId }).from(defaultHidden).where(inArray(defaultHidden.entityId, ids))).map((r) => r.id));
  return things.map((t) => ({ ...t, listed: listed.has(t.id) }));
}

// Hides a known thing for everyone: onto the list, and hidden there and then for every
// account that exists. Done again for a thing already on the list, it hides it again for
// anyone who had shown it.
export async function addDefault(entityId: string): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  const entity = await db.query.entities.findFirst({ where: eq(entities.id, entityId), columns: { id: true, sameAs: true } });
  if (!entity) return false;
  const thing = entity.sameAs ?? entity.id;
  await db.insert(defaultHidden).values({ entityId: thing, pushedAt: new Date() }).onConflictDoUpdate({ target: defaultHidden.entityId, set: { pushedAt: new Date() } });
  await db.execute(sql`insert into hidden_entities (user_id, entity_id) select id, ${thing}::uuid from users on conflict do nothing`);
  defaultThingsKept = null; // visitors see the change at once
  return true;
}

// Off the list. Accounts that already have it hidden keep it hidden.
export async function removeDefault(entityId: string): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  defaultThingsKept = null;
  return (await db.delete(defaultHidden).where(eq(defaultHidden.entityId, entityId)).returning({ id: defaultHidden.entityId })).length > 0;
}

// A new account's start: every active entry, hidden.
// The things on the default hide list, for someone who is not signed in:
// they see every analysis as a new account would. Kept for half a minute, as
// a page being analysed asks again and again.
let defaultThingsKept: { at: number; ids: Set<string> } | null = null;
export async function defaultThings(): Promise<Set<string>> {
  if (defaultThingsKept && Date.now() - defaultThingsKept.at < 30_000) return defaultThingsKept.ids;
  const rows = await db
    .select({ id: sql<string>`coalesce(${entities.sameAs}, ${entities.id})` })
    .from(defaultHidden)
    .innerJoin(entities, eq(entities.id, defaultHidden.entityId))
    .where(eq(defaultHidden.active, true));
  defaultThingsKept = { at: Date.now(), ids: new Set(rows.map((r) => r.id)) };
  return defaultThingsKept.ids;
}

export async function giveDefaults(userId: string): Promise<void> {
  const list = await db.select({ entityId: defaultHidden.entityId }).from(defaultHidden).where(eq(defaultHidden.active, true));
  if (list.length) await db.insert(hiddenEntities).values(list.map((l) => ({ userId, entityId: l.entityId }))).onConflictDoNothing();
}

// What is hidden, as names, for the Trends page's read-only list: everything
// hidden for everyone, and what this person has hidden on top of that (the
// things hidden for everyone are in every account too, so they are left out).
export type HiddenName = { id: string; name: string; kind: EntityKind };
export async function hiddenLists(userId: string | null): Promise<{ everyone: HiddenName[]; mine: HiddenName[] | null }> {
  const everyone = (await db
    .select({ id: entities.id, name: entities.name, kind: entities.kind })
    .from(defaultHidden)
    .innerJoin(entities, eq(entities.id, defaultHidden.entityId))
    .where(eq(defaultHidden.active, true))
    .orderBy(sql`lower(${entities.name})`)) as HiddenName[];
  if (!userId) return { everyone, mine: null };
  const global = new Set(everyone.map((e) => e.id));
  const mine = ((await db
    .select({ id: entities.id, name: entities.name, kind: entities.kind })
    .from(hiddenEntities)
    .innerJoin(entities, eq(entities.id, hiddenEntities.entityId))
    .where(eq(hiddenEntities.userId, userId))
    .orderBy(sql`lower(${entities.name})`)) as HiddenName[]).filter((e) => !global.has(e.id));
  return { everyone, mine };
}
