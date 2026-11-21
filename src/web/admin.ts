import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { defaultHidden, entities, hiddenEntities, users, type EntityKind } from "../db/schema.js";
import { findOrCreateEntity } from "../analysis/identity.js";

// What /admin changes. For now one setting: the default hide list, the
// things every new account starts with hidden. A person's own hides live in
// hidden_entities (see notebook.ts); this list only ever adds rows there,
// when an account is made or when an entry is pushed to the existing ones.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HIDEABLE: EntityKind[] = ["tool", "term", "argument", "tip"];

export type DefaultRow = { entityId: string; kind: EntityKind; name: string; names: string[]; active: boolean; pushedAt: Date | null; createdAt: Date; hiddenFor: number };
export type Defaults = { rows: DefaultRow[]; accounts: number; mine: number };

// The list, the latest entry first, with how many accounts have each hidden now.
export async function loadDefaults(adminId: string): Promise<Defaults> {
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
  const [{ n: mine } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(hiddenEntities).where(eq(hiddenEntities.userId, adminId));
  return {
    rows: list.map((r) => ({ ...r, names: [...new Set(others.filter((o) => o.of === r.entityId).map((o) => o.name))], hiddenFor: countOf.get(r.entityId) ?? 0 })),
    accounts,
    mine,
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

// Adds a known thing to the list.
export async function addDefault(entityId: string): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  const entity = await db.query.entities.findFirst({ where: eq(entities.id, entityId), columns: { id: true, sameAs: true } });
  if (!entity) return false;
  await db.insert(defaultHidden).values({ entityId: entity.sameAs ?? entity.id }).onConflictDoNothing();
  return true;
}

// Adds a thing by name, making it if the site has not met it yet (it is
// compared with the known things the next time an analysis runs).
export async function addDefaultByName(kind: EntityKind, name: string): Promise<boolean> {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!clean || !(kind === "tool" || kind === "term")) return false;
  const entity = await findOrCreateEntity(kind, clean);
  return addDefault(entity.id);
}

// Everything the administrator has hidden themself goes onto the list.
export async function addMine(adminId: string): Promise<number> {
  const mine = await db
    .select({ id: sql<string>`coalesce(${entities.sameAs}, ${entities.id})` })
    .from(hiddenEntities)
    .innerJoin(entities, eq(entities.id, hiddenEntities.entityId))
    .where(eq(hiddenEntities.userId, adminId));
  if (!mine.length) return 0;
  const made = await db.insert(defaultHidden).values(mine.map((m) => ({ entityId: m.id }))).onConflictDoNothing().returning({ id: defaultHidden.entityId });
  return made.length;
}

// On: new accounts get it. Off: it stays on the list and nobody gets it.
export async function setDefaultActive(entityId: string, active: boolean): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  return (await db.update(defaultHidden).set({ active }).where(eq(defaultHidden.entityId, entityId)).returning({ id: defaultHidden.entityId })).length > 0;
}

// Off the list. Accounts that already have it hidden keep it hidden.
export async function removeDefault(entityId: string): Promise<boolean> {
  if (!UUID.test(entityId)) return false;
  return (await db.delete(defaultHidden).where(eq(defaultHidden.entityId, entityId)).returning({ id: defaultHidden.entityId })).length > 0;
}

// Hides one entry for every account that exists now. Returns how many
// accounts it was newly hidden for; null when there is no such entry.
export async function pushDefault(entityId: string): Promise<number | null> {
  if (!UUID.test(entityId)) return null;
  const entry = await db.query.defaultHidden.findFirst({ where: eq(defaultHidden.entityId, entityId) });
  if (!entry) return null;
  const made = await db.execute(sql`insert into hidden_entities (user_id, entity_id) select id, ${entityId}::uuid from users on conflict do nothing returning user_id`);
  await db.update(defaultHidden).set({ pushedAt: new Date() }).where(eq(defaultHidden.entityId, entityId));
  return made.rowCount ?? 0;
}

// A new account's start: every active entry, hidden.
export async function giveDefaults(userId: string): Promise<void> {
  const list = await db.select({ entityId: defaultHidden.entityId }).from(defaultHidden).where(eq(defaultHidden.active, true));
  if (list.length) await db.insert(hiddenEntities).values(list.map((l) => ({ userId, entityId: l.entityId }))).onConflictDoNothing();
}
