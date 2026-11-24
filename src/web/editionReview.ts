import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { editionReviews, type ReviewAnswer } from "../db/schema.js";

// The editor's review of an edition, at the foot of the report. The editor answers the same
// few questions after each edition; the model that wrote it replies, from a Claude Code session
// (src/worker/review-reply.ts), with what it will do about them next time. Everyone can read both.

// `rated`: answered with a mark out of five (and a word about it, if wanted).
export const REVIEW_QUESTIONS: { q: string; rated: boolean; hint: string }[] = [
  { q: "Overall, how good was this issue?", rated: true, hint: "Why that mark?" },
  { q: "How much of it could you put to use this week?", rated: true, hint: "What, for instance?" },
  { q: "What was the most useful part?", rated: false, hint: "A topic, a tip, a tool, a line" },
  { q: "What should have been left out?", rated: false, hint: "What you skimmed or skipped" },
  { q: "What should the next issue do differently?", rated: false, hint: "The one change that would matter most" },
];
export const REVIEW_MOST = 2000; // characters in one answer

export type Review = { answers: ReviewAnswer[]; fixes: string[]; reply: string | null; at: Date };

export async function reviewOf(slug: string): Promise<Review | null> {
  const [row] = await db.select().from(editionReviews).where(eq(editionReviews.edition, slug));
  return row ? { answers: row.answers, fixes: row.fixes, reply: row.reply, at: row.updatedAt } : null;
}

// What the editor sent, checked against the questions: a mark where one is asked for, and no answer too long.
export function readAnswers(sent: unknown): ReviewAnswer[] | { error: string } {
  if (!Array.isArray(sent) || sent.length !== REVIEW_QUESTIONS.length) return { error: "Answer each question first." };
  const answers: ReviewAnswer[] = [];
  for (const [i, ask] of REVIEW_QUESTIONS.entries()) {
    const one = sent[i] as { rating?: unknown; text?: unknown } | null;
    const text = typeof one?.text === "string" ? one.text.trim() : "";
    if (text.length > REVIEW_MOST) return { error: `Keep each answer under ${REVIEW_MOST} characters.` };
    if (ask.rated) {
      const rating = Number(one?.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Give the first two questions a mark out of five." };
      answers.push({ q: ask.q, rating, text });
    } else answers.push({ q: ask.q, text });
  }
  if (!answers.some((a) => a.text)) return { error: "Say something in at least one answer, so there is something to reply to." };
  return answers;
}

// The editor's answers, new or given again: any earlier reply goes, since it answered something else.
export async function saveReview(slug: string, answers: ReviewAnswer[]): Promise<void> {
  const now = new Date();
  await db
    .insert(editionReviews)
    .values({ edition: slug, answers, fixes: [], reply: null })
    .onConflictDoUpdate({ target: editionReviews.edition, set: { answers, fixes: [], reply: null, updatedAt: now } });
}

// The model's reply, only while there is none. `fixed`: the answers' words with obvious typos put right, one for each answer.
export async function answerReview(slug: string, reply: string, fixed?: string[], fixes: string[] = []): Promise<boolean> {
  const review = await reviewOf(slug);
  if (!review || review.reply) return false;
  const answers = fixed && fixed.length === review.answers.length ? review.answers.map((a, i) => ({ ...a, text: fixed[i]!.trim() })) : review.answers;
  const done = await db
    .update(editionReviews)
    .set({ reply, answers, fixes, updatedAt: new Date() })
    // Only if the answers are still the ones this reply was written to (the editor may have answered again meanwhile).
    .where(and(eq(editionReviews.edition, slug), isNull(editionReviews.reply), sql`${editionReviews.answers} = ${JSON.stringify(review.answers)}::jsonb`))
    .returning({ edition: editionReviews.edition });
  return done.length > 0;
}
