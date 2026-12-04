import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { editionReviews, type ReviewAnswer } from "../db/schema.js";
import { stateOf, type ReplyState } from "../edition/replies.js";

// The editor's review of an edition, at the foot of the report. The editor answers the same
// few questions after each edition; the model that wrote it replies the moment he sends them,
// through Anthropic's API (src/edition/replies.ts), with what it will do about them next time.
// Everyone can read both; the model and the cost of the reply are for the editor alone.

// `rated`: answered with a mark out of five alone, no words. The others are answered in words alone.
export const REVIEW_QUESTIONS: { q: string; rated: boolean; hint: string }[] = [
  { q: "Overall, how good was this issue?", rated: true, hint: "" },
  { q: "How much of it could you put to use this week?", rated: true, hint: "" },
  { q: "What was the most useful part?", rated: false, hint: "A topic, a tip, a tool, a line" },
  { q: "What should the next issue do differently?", rated: false, hint: "The one change that would matter most" },
];
export const REVIEW_MOST = 2000; // characters in one answer

// `state`: how the reply stands while there is none (replies.ts).
export type Review = { answers: ReviewAnswer[]; fixes: string[]; reply: string | null; model: string | null; costUsd: number | null; state: ReplyState | null; at: Date };

export async function reviewOf(slug: string): Promise<Review | null> {
  const [row] = await db.select().from(editionReviews).where(eq(editionReviews.edition, slug));
  return row
    ? { answers: row.answers, fixes: row.fixes, reply: row.reply, model: row.replyModel, costUsd: row.replyCostUsd, state: stateOf({ waiting: !row.reply, replyState: row.replyState, replyStartedAt: row.replyStartedAt }), at: row.updatedAt }
    : null;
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
      answers.push({ q: ask.q, rating, text: "" });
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
    .onConflictDoUpdate({ target: editionReviews.edition, set: { answers, fixes: [], reply: null, replyModel: null, replyCostUsd: null, updatedAt: now } });
}
