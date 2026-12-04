import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { editionNotes, editionReviews, editionRows } from "../db/schema.js";
import { fileEditions, type EditionData } from "./editions.js";

// The issues the job writes (src/worker/edition-write.ts), from draft to published. A draft is
// saved under a new address every time, opens for an administrator alone, and is published or
// deleted from /admin/drafts. Publishing numbers it one above the highest published issue and
// makes it public at once; a published issue is never deleted or unpublished here.

// A draft's address: the day after the window's last day (a window ending 3 December is
// /report/2026-12-04), with -2, -3 and so on added when that is taken.
export const dayAfter = (to: string): string => new Date(Date.parse(`${to}T00:00:00Z`) + 24 * 3600 * 1000).toISOString().slice(0, 10);
export function freeSlug(day: string, taken: Set<string>): string {
  if (!taken.has(day)) return day;
  let n = 2;
  while (taken.has(`${day}-${n}`)) n++;
  return `${day}-${n}`;
}
// The address for a new draft of a window ending `to`: taken by a file, or by any row, draft or published.
export async function slugFor(to: string): Promise<string> {
  const day = dayAfter(to);
  const rows = await db.select({ slug: editionRows.slug }).from(editionRows).where(sql`${editionRows.slug} = ${day} or ${editionRows.slug} like ${`${day}-%`}`);
  return freeSlug(day, new Set([...fileEditions().map((e) => e.slug), ...rows.map((r) => r.slug)]));
}

// The number the next issue to be published gets: one above the highest published, files included.
export const numberAfter = (published: number[]): number => Math.max(0, ...published) + 1;
export async function nextNumber(): Promise<number> {
  const [row] = await db.select({ most: sql<number | null>`max(${editionRows.number})` }).from(editionRows).where(eq(editionRows.status, "published"));
  return numberAfter([...fileEditions().map((e) => e.number), Number(row?.most ?? 0)]);
}

// A new draft, under a new address. `content` is the whole issue as editions.ts reads it.
export async function saveDraft(d: { window: { from: string; to: string }; model: string; costUsd: number | null; content: Omit<EditionData, "slug" | "status" | "number"> }): Promise<string> {
  // Two runs at once could reach for the same address: the second takes the next one.
  for (let tries = 0; tries < 5; tries++) {
    const slug = await slugFor(d.window.to);
    const made = await db
      .insert(editionRows)
      .values({ slug, status: "draft", number: null, windowFrom: d.window.from, windowTo: d.window.to, model: d.model, costUsd: d.costUsd, content: { ...d.content, slug, status: "draft", number: 0 } })
      .onConflictDoNothing()
      .returning({ slug: editionRows.slug });
    if (made[0]) return made[0].slug;
  }
  throw new Error("Could not find a free address for the draft.");
}

export type Draft = { slug: string; headline: string; window: { from: string; to: string }; model: string; createdAt: Date };

// Every unpublished draft, the newest first.
export async function listDrafts(): Promise<Draft[]> {
  const rows = await db
    .select({ slug: editionRows.slug, content: editionRows.content, from: editionRows.windowFrom, to: editionRows.windowTo, model: editionRows.model, createdAt: editionRows.createdAt })
    .from(editionRows)
    .where(eq(editionRows.status, "draft"))
    .orderBy(desc(editionRows.createdAt), desc(editionRows.slug));
  return rows.map((r) => ({ slug: r.slug, headline: String(r.content.headline ?? r.slug), window: { from: r.from, to: r.to }, model: r.model, createdAt: r.createdAt }));
}

// Publishes a draft: public at once, numbered one above the highest published issue. Null when
// it is not a draft any more (published or deleted meanwhile, in another tab).
export async function publishDraft(slug: string): Promise<{ number: number; headline: string } | null> {
  for (let tries = 0; tries < 3; tries++) {
    const number = await nextNumber();
    try {
      const [done] = await db
        .update(editionRows)
        .set({ status: "published", number, publishedAt: new Date(), content: sql`${editionRows.content} || ${JSON.stringify({ status: "published", number })}::jsonb` })
        .where(and(eq(editionRows.slug, slug), eq(editionRows.status, "draft")))
        .returning({ number: editionRows.number, content: editionRows.content });
      return done ? { number: done.number!, headline: String(done.content.headline ?? slug) } : null;
    } catch (err) {
      // Another issue took that number in the same moment: count again.
      if ((err as { code?: string }).code !== "23505" && (err as { cause?: { code?: string } }).cause?.code !== "23505") throw err;
    }
  }
  return null;
}

// Deletes a draft, with every note and the survey on it. A published issue is never deleted.
// Null when there is no such draft (published or deleted meanwhile).
export async function deleteDraft(slug: string): Promise<{ headline: string } | null> {
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(editionRows)
      .where(and(eq(editionRows.slug, slug), eq(editionRows.status, "draft")))
      .returning({ content: editionRows.content });
    if (!gone) return null;
    await tx.delete(editionNotes).where(eq(editionNotes.edition, slug));
    await tx.delete(editionReviews).where(eq(editionReviews.edition, slug));
    return { headline: String(gone.content.headline ?? slug) };
  });
}

