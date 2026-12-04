import { and, asc, desc, eq, lt, ne, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { editionJobs } from "../db/schema.js";
import { getQueue, QUEUES, type EditionJob } from "../db/queue.js";
import { AN_HOUR, daysError, defaultDays, BEING_WRITTEN, NOT_STARTED } from "../shared/draftDays.js";
import { deleteDraft } from "./editionDrafts.js";
import { latestPublished } from "./editions.js";

// The drafts of Field Notes being written from /admin/drafts. Starting one records it here, says so
// to the worker (src/worker/index.ts), and the page shows the row from then on, on every device:
// being written, then either a draft like any other (the row goes, the draft is in the list) or
// "Not written" with the reason, which stays until the editor removes it. One at a time, because
// each costs money; and a failed one is never started again by itself.

// A draft with no result after this long is put down as failed, so a row never says "being written"
// for ever (the worker went away, or the model never answered).
export const GIVE_UP_MS = 60 * 60 * 1000;

export type Job = { id: string; from: string; to: string; status: "writing" | "failed"; reason: string | null; startedAt: Date };

// The day now, in UTC.
export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

// Whether an attempt marked "writing" at `startedAt` has gone on too long.
export const tooLong = (startedAt: Date, now: Date = new Date()): boolean => now.getTime() - startedAt.getTime() >= GIVE_UP_MS;

// Puts down as failed any attempt that has had an hour and no result.
async function sweep(now: Date = new Date()): Promise<void> {
  await db
    .update(editionJobs)
    .set({ status: "failed", reason: AN_HOUR, finishedAt: now })
    .where(and(eq(editionJobs.status, "writing"), lt(editionJobs.startedAt, new Date(now.getTime() - GIVE_UP_MS))));
}

// The attempts that are not done: the one being written and those that failed, the newest first.
export async function listJobs(): Promise<Job[]> {
  await sweep();
  const rows = await db.select().from(editionJobs).where(ne(editionJobs.status, "done")).orderBy(desc(editionJobs.startedAt), asc(editionJobs.id));
  return rows.map((r) => ({ id: r.id, from: r.windowFrom, to: r.windowTo, status: r.status === "writing" ? "writing" : "failed", reason: r.reason, startedAt: r.startedAt }));
}

// The days the New Draft box opens with, and today (UTC).
export async function boxDays(now: Date = new Date()): Promise<{ from: string; to: string; today: string }> {
  const today = todayUtc(now);
  const latest = await latestPublished();
  return { ...(defaultDays(latest?.window.to ?? null, today) ?? { from: "", to: "" }), today };
}

export type Started = { ok: true; id: string } | { ok: false; status: 400 | 409 | 502; error: string };

// Starts a draft for these days: checked again here (the box's own check is only a courtesy), refused
// while another is being written, then recorded and given to the worker.
export async function startJob(from: unknown, to: unknown, now: Date = new Date()): Promise<Started> {
  const bad = daysError(from, to, todayUtc(now));
  if (bad) return { ok: false, status: 400, error: bad.message };
  await sweep(now);
  let id: string;
  try {
    const [made] = await db.insert(editionJobs).values({ windowFrom: String(from), windowTo: String(to), startedAt: now }).returning({ id: editionJobs.id });
    id = made!.id;
  } catch (err) {
    // The index lets one be written at a time: a second, or two presses at once, finds it taken.
    if ((err as { code?: string }).code === "23505" || (err as { cause?: { code?: string } }).cause?.code === "23505") return { ok: false, status: 409, error: BEING_WRITTEN };
    throw err;
  }
  try {
    const queue = await getQueue();
    const sent = await queue.send(QUEUES.edition, { jobId: id } satisfies EditionJob);
    if (!sent) throw new Error("the queue took nothing");
  } catch (err) {
    // Not handed to the worker: it is not being written, and no row stays to say so.
    console.error("[edition] could not start a draft:", err);
    await db.delete(editionJobs).where(eq(editionJobs.id, id));
    return { ok: false, status: 502, error: NOT_STARTED };
  }
  return { ok: true, id };
}

// The worker takes an attempt up: its days, or null when it is not being written any more (put
// down as failed after an hour, or removed, while it waited in the queue).
export async function jobToWrite(id: string): Promise<{ from: string; to: string } | null> {
  const [row] = await db.select().from(editionJobs).where(and(eq(editionJobs.id, id), eq(editionJobs.status, "writing")));
  return row && !tooLong(row.startedAt) ? { from: row.windowFrom, to: row.windowTo } : null;
}

// The worker has a draft saved at `slug`. If the attempt was put down as failed meanwhile (an hour
// passed), the draft is taken away again, so that a row that says "Not written" never has a draft behind it.
export async function jobDone(id: string, slug: string): Promise<boolean> {
  const [row] = await db
    .update(editionJobs)
    .set({ status: "done", slug, finishedAt: new Date() })
    .where(and(eq(editionJobs.id, id), eq(editionJobs.status, "writing")))
    .returning({ id: editionJobs.id });
  if (!row) await deleteDraft(slug);
  return !!row;
}

export async function jobFailed(id: string, reason: string): Promise<void> {
  await db
    .update(editionJobs)
    .set({ status: "failed", reason, finishedAt: new Date() })
    .where(and(eq(editionJobs.id, id), eq(editionJobs.status, "writing")));
}

// Takes a failed attempt off the list. Null for one that is gone, or is being written (that cannot be removed).
export async function removeJob(id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return false;
  const gone = await db.delete(editionJobs).where(and(eq(editionJobs.id, id), eq(editionJobs.status, "failed"))).returning({ id: editionJobs.id });
  return gone.length > 0;
}
