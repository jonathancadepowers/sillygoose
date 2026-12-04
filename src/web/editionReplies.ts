import Anthropic from "@anthropic-ai/sdk";
import { and, eq, gt, sql } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { editionNotes, editionReplyCosts, editionReviews, editionRows } from "../db/schema.js";
import { gatherVideos } from "../edition/gather.js";
import { GIVE_UP_MS, ModelGone, replier, type Llm, type Store } from "../edition/replies.js";
import { notesOf } from "./editionNotes.js";

// The answers to the editor's notes and review (src/edition/replies.ts), wired to the database and
// to Anthropic's API. The web process writes them: the routes start one as his words are saved.

const lastIsHis = sql`${editionNotes.turns} -> -1 ->> 'who' = 'editor'`;

const store: Store = {
  async claimNote(slug, key, renew, staleBefore) {
    const [row] = await db
      .update(editionNotes)
      .set({ replyState: "writing", replyAttempt: crypto.randomUUID(), replyStartedAt: new Date() })
      .where(and(eq(editionNotes.edition, slug), eq(editionNotes.key, key), lastIsHis, renew ? sql`true` : sql`(${editionNotes.replyState} is distinct from 'writing' or ${editionNotes.replyStartedAt} < ${staleBefore.toISOString()}::timestamptz)`))
      .returning();
    if (row) return { attempt: row.replyAttempt!, note: { where: row.place, quote: row.quote, turns: row.turns } };
    const [busy] = await db.select({ key: editionNotes.key }).from(editionNotes).where(and(eq(editionNotes.edition, slug), eq(editionNotes.key, key), lastIsHis));
    return busy ? "busy" : null;
  },
  async limitNote(slug, key) {
    await db
      .update(editionNotes)
      .set({ replyState: "limit", replyAttempt: null, replyStartedAt: null })
      .where(and(eq(editionNotes.edition, slug), eq(editionNotes.key, key), lastIsHis));
  },
  async answerNote(slug, key, attempt, turns, seen) {
    const done = await db
      .update(editionNotes)
      .set({ turns, replyState: null, replyAttempt: null, replyStartedAt: null, updatedAt: new Date() })
      .where(and(eq(editionNotes.edition, slug), eq(editionNotes.key, key), eq(editionNotes.replyAttempt, attempt), sql`jsonb_array_length(${editionNotes.turns}) = ${seen}`))
      .returning({ key: editionNotes.key });
    return done.length > 0;
  },
  async failNote(slug, key, attempt) {
    await db
      .update(editionNotes)
      .set({ replyState: "failed" })
      .where(and(eq(editionNotes.edition, slug), eq(editionNotes.key, key), eq(editionNotes.replyAttempt, attempt)));
  },
  async claimReview(slug, renew, staleBefore) {
    const [row] = await db
      .update(editionReviews)
      .set({ replyState: "writing", replyAttempt: crypto.randomUUID(), replyStartedAt: new Date() })
      .where(and(eq(editionReviews.edition, slug), sql`${editionReviews.reply} is null`, renew ? sql`true` : sql`(${editionReviews.replyState} is distinct from 'writing' or ${editionReviews.replyStartedAt} < ${staleBefore.toISOString()}::timestamptz)`))
      .returning();
    if (row) return { attempt: row.replyAttempt!, answers: row.answers };
    const [busy] = await db.select({ e: editionReviews.edition }).from(editionReviews).where(and(eq(editionReviews.edition, slug), sql`${editionReviews.reply} is null`));
    return busy ? "busy" : null;
  },
  async limitReview(slug) {
    await db
      .update(editionReviews)
      .set({ replyState: "limit", replyAttempt: null, replyStartedAt: null })
      .where(and(eq(editionReviews.edition, slug), sql`${editionReviews.reply} is null`));
  },
  async answerReview(slug, attempt, r) {
    const done = await db
      .update(editionReviews)
      .set({ reply: r.reply, answers: r.answers, fixes: r.fixes, replyModel: r.model, replyCostUsd: r.costUsd, replyState: null, replyAttempt: null, replyStartedAt: null, updatedAt: new Date() })
      .where(and(eq(editionReviews.edition, slug), eq(editionReviews.replyAttempt, attempt), sql`${editionReviews.reply} is null`))
      .returning({ edition: editionReviews.edition });
    return done.length > 0;
  },
  async failReview(slug, attempt) {
    await db
      .update(editionReviews)
      .set({ replyState: "failed" })
      .where(and(eq(editionReviews.edition, slug), eq(editionReviews.replyAttempt, attempt)));
  },
  async spent() {
    const [row] = await db
      .select({ usd: sql<number | null>`sum(${editionReplyCosts.costUsd})` })
      .from(editionReplyCosts)
      .where(gt(editionReplyCosts.createdAt, new Date(Date.now() - 24 * 3600 * 1000)));
    return Number(row?.usd ?? 0);
  },
  async spend(e) {
    const [row] = await db.insert(editionReplyCosts).values(e).returning({ id: editionReplyCosts.id });
    return row!.id;
  },
  async respend(id, costUsd) {
    await db.update(editionReplyCosts).set({ costUsd }).where(eq(editionReplyCosts.id, id));
  },
  async writer(slug) {
    const [row] = await db.select({ model: editionRows.model }).from(editionRows).where(eq(editionRows.slug, slug));
    return row?.model ?? null;
  },
  videos: (ids) => gatherVideos([...new Set(ids)]),
  notes: (e) => notesOf(e),
};

let client: Anthropic | null = null;
const anthropic = (): Anthropic => {
  if (!config.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
  return (client ??= new Anthropic({ apiKey: config.ANTHROPIC_API_KEY }));
};
const format = (schema: object) => ({ type: "json_schema" as const, schema: schema as Record<string, unknown> });

const llm: Llm = {
  async count({ model, system, message, schema }) {
    try {
      const told = await anthropic().messages.countTokens({ model, system, messages: [{ role: "user", content: message }], output_config: { format: format(schema) } });
      return told.input_tokens;
    } catch (err) {
      if (err instanceof Anthropic.NotFoundError) throw new ModelGone(err.message);
      throw err;
    }
  },
  async ask({ model, system, message, schema, maxTokens, signal }) {
    // A short answer, so not streamed. Medium effort: the model's thinking counts against the
    // room the price of one reply leaves it.
    const done = await anthropic().messages.create(
      { model, max_tokens: maxTokens, system, messages: [{ role: "user", content: message }], output_config: { effort: "medium", format: format(schema) } },
      { signal, timeout: GIVE_UP_MS },
    );
    return { text: done.content.map((b) => (b.type === "text" ? b.text : "")).join(""), usage: done.usage, stop: done.stop_reason };
  },
};

export const replies = replier({
  store,
  llm,
  settings: () => ({ defaultModel: config.REPLY_DEFAULT_MODEL, mostUsd: config.REPLY_MOST_USD, dailyUsd: config.REPLY_DAILY_USD }),
});
