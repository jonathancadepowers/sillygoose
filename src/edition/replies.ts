// The model answers the editor's notes and his review on an issue of the report by itself, the
// moment he sends, through Anthropic's API (answer.ts says what it is given). Nothing is run by
// hand. The answer lands in the note's thread, or under the review, and the page brings it in.
//
// The answering model is the one recorded as the issue's writer; an issue with none (Issue 01) is
// answered by the default (REPLY_DEFAULT_MODEL), as is one whose writer can no longer be called. No
// reply may cost more than REPLY_MOST_USD, and all of them together no more than REPLY_DAILY_USD in
// 24 hours: past that his words still save, and the note says the limit is reached.
//
// While he spoke last, a note (or the review) is "writing", "failed" (the call failed, or two
// minutes passed with no answer), "limit", or, when nothing is being written (sent before replies
// were written here, or cut off by a restart), left waiting: "stuck". Saying more while an answer is
// being written drops that answer and starts one to the whole thread; so does sending the review
// again. An answer is kept only if it is still the one wanted: same attempt, nothing said since.
//
// The database and the model are given from outside (src/web/editionReplies.ts), so that all of this
// can be tested without either.
import { randomUUID } from "node:crypto";
import type { NoteTurn, ReviewAnswer } from "../db/schema.js";
import { claudeCostUsd, type ClaudeUsage } from "../providers/llm/pricing.js";
import type { Edition, EditionNote } from "../web/editions.js";
import { citedBy, guess, howMany, noteMessage, NOTE_SCHEMA, noteSystem, readNoteAnswer, readReviewAnswer, reviewMessage, REVIEW_SCHEMA, reviewSystem, roomFor, ROOM, sourceChunks, sourceText, unanswered, type Price } from "./answer.js";
import type { WindowVideo } from "./gather.js";

export type ReplyState = "writing" | "failed" | "limit" | "stuck";
// A reply being written is given up after this long, and shows as failed.
export const GIVE_UP_MS = 2 * 60 * 1000;
// One marked "writing" for longer than this is not being written by anything (the process that was
// writing it has gone), and shows as left waiting.
export const STALE_MS = GIVE_UP_MS + 20 * 1000;

// How a note, or the review, stands for the editor: null when it has its answer.
export function stateOf(r: { waiting: boolean; replyState: string | null; replyStartedAt: Date | null }, now = Date.now()): ReplyState | null {
  if (!r.waiting) return null;
  if (r.replyState === "failed" || r.replyState === "limit") return r.replyState;
  if (r.replyState === "writing" && r.replyStartedAt && now - r.replyStartedAt.getTime() < STALE_MS) return "writing";
  return "stuck";
}

// The model cannot be asked: there is no such model any more, or no price on file to keep it within the cap.
export class ModelGone extends Error {}

export type Llm = {
  // The prompt's size in tokens, exactly as the model will count it.
  count(r: { model: string; system: string; message: string; schema: object }): Promise<number>;
  ask(r: { model: string; system: string; message: string; schema: object; maxTokens: number; signal: AbortSignal }): Promise<{ text: string; usage: ClaudeUsage; stop: string | null }>;
};
export type Settings = { defaultModel: string; mostUsd: number; dailyUsd: number };
export type NoteRow = { where: string; quote: string; turns: NoteTurn[] };
// `claim`: marks it as being written, under a new attempt, if it waits for an answer. `renew`: even
// while another answer is being written (he said more); otherwise not then ("busy").
export type Store = {
  claimNote(slug: string, key: string, renew: boolean, staleBefore: Date): Promise<{ attempt: string; note: NoteRow } | "busy" | null>;
  limitNote(slug: string, key: string): Promise<void>;
  answerNote(slug: string, key: string, attempt: string, turns: NoteTurn[], seen: number): Promise<boolean>;
  failNote(slug: string, key: string, attempt: string): Promise<void>;
  claimReview(slug: string, renew: boolean, staleBefore: Date): Promise<{ attempt: string; answers: ReviewAnswer[] } | "busy" | null>;
  limitReview(slug: string): Promise<void>;
  answerReview(slug: string, attempt: string, r: { reply: string; answers: ReviewAnswer[]; fixes: string[]; model: string; costUsd: number }): Promise<boolean>;
  failReview(slug: string, attempt: string): Promise<void>;
  // What replies have cost in the last 24 hours; a call's cost, written as it starts (at the most it
  // may cost) and put right when it ends.
  spent(): Promise<number>;
  spend(e: { edition: string; note: string | null; model: string; costUsd: number }): Promise<string>;
  respend(id: string, costUsd: number): Promise<void>;
  // The model recorded as the issue's writer; null for an issue with none.
  writer(slug: string): Promise<string | null>;
  videos(publicIds: string[]): Promise<WindowVideo[]>;
  notes(e: Edition): Promise<EditionNote[]>;
};

type Written = { model: string; costUsd: number; text: string };

export function replier(o: { store: Store; llm: Llm; settings: () => Settings; prices?: (model: string) => Price | null; giveUpMs?: number; log?: (line: string) => void }) {
  const { store, llm } = o;
  const log = o.log ?? ((line: string) => console.error(line));
  const priceOf = o.prices ?? ((model: string) => priceFromTable(model));
  const running = new Map<string, AbortController>();

  // Stops an answer under way, which will then be kept by nothing.
  const drop = (id: string) => {
    running.get(id)?.abort("superseded");
    running.delete(id);
  };

  // The models to try, in order: the writer, then the default.
  const models = async (slug: string): Promise<string[]> => {
    const writer = await store.writer(slug).catch(() => null);
    const fallback = o.settings().defaultModel;
    return writer && writer !== fallback ? [writer, fallback] : [fallback];
  };

  // Asks one model, within the price of one reply. `build` gives the prompt with the first n pieces of
  // source data, and a guess at each piece's size; as many are given as leave the answer `room.floor`
  // tokens within the cap, and no answer is attempted with less than `room.least`.
  async function once(model: string, slug: string, note: string | null, signal: AbortSignal, room: { most: number; floor: number; least: number }, build: (model: string) => { system: string; schema: object; message: (n: number) => string; chunks: number[] }): Promise<Written> {
    const price = priceOf(model);
    if (!price) throw new ModelGone(`no price on file for ${model}`);
    const cap = o.settings().mostUsd;
    const b = build(model);
    const count = (n: number) => llm.count({ model, system: b.system, message: b.message(n), schema: b.schema });
    let n = howMany(await count(0), b.chunks, price, cap, room.floor);
    let tokens = n ? await count(n) : await count(0);
    let space = roomFor(tokens, price, cap, room.most);
    // The guesses were long: drop source data from the end until the answer has its room.
    for (let tries = 0; space < room.floor && n > 0 && tries < 6; tries++) {
      let over = Math.ceil(((room.floor - space) * price.output) / price.input);
      while (n > 0 && over > 0) over -= b.chunks[--n]!;
      tokens = await count(n);
      space = roomFor(tokens, price, cap, room.most);
    }
    if (space < room.least) throw new Error(`the issue and thread alone come to ${tokens} tokens, which leaves too little of the $${cap} for an answer`);
    signal.throwIfAborted();
    const ledger = await store.spend({ edition: slug, note, model, costUsd: (tokens * price.input + space * price.output) / 1e6 });
    let answer: Awaited<ReturnType<Llm["ask"]>>;
    try {
      answer = await llm.ask({ model, system: b.system, message: b.message(n), schema: b.schema, maxTokens: space, signal });
    } catch (err) {
      // Never answered: nothing was spent, unless it was cut off while being written.
      if (!signal.aborted) await store.respend(ledger, 0).catch(() => {});
      throw err;
    }
    const costUsd = claudeCostUsd(model, answer.usage) ?? 0;
    await store.respend(ledger, costUsd).catch(() => {});
    if (answer.stop === "refusal") throw new Error(`${model} declined to answer`);
    if (answer.stop === "max_tokens") throw new Error(`${model} ran out of room before it finished`);
    return { model, costUsd, text: answer.text };
  }

  // Tries the writer, then the default if the writer can no longer be called.
  async function ask(slug: string, note: string | null, signal: AbortSignal, room: (typeof ROOM)["note"] | (typeof ROOM)["review"], build: Parameters<typeof once>[5]): Promise<Written> {
    let last: unknown = null;
    for (const model of await models(slug)) {
      try {
        return await once(model, slug, note, signal, room, build);
      } catch (err) {
        if (!(err instanceof ModelGone)) throw err;
        log(`[replies] ${model} cannot be called (${err.message}); trying the default`);
        last = err;
      }
    }
    throw last;
  }

  // Runs an answer to the end, or to its failure, with the clock on it.
  function run(id: string, work: (signal: AbortSignal) => Promise<void>, failed: () => Promise<void>): Promise<void> {
    drop(id);
    const ctl = new AbortController();
    running.set(id, ctl);
    const clock = setTimeout(() => ctl.abort("timeout"), o.giveUpMs ?? GIVE_UP_MS);
    return work(ctl.signal)
      .catch(async (err) => {
        if (ctl.signal.reason === "superseded") return;
        log(`[replies] ${id}: the answer failed: ${ctl.signal.reason === "timeout" ? "no answer in two minutes" : ((err as Error)?.message ?? err)}`);
        await failed().catch((e) => log(`[replies] ${id}: could not say so: ${(e as Error).message}`));
      })
      .finally(() => {
        clearTimeout(clock);
        if (running.get(id) === ctl) running.delete(id);
      });
  }

  const overLimit = async () => (await store.spent()) >= o.settings().dailyUsd;

  // Starts the answer to a note that waits for one. `renew`: he has just said more, so an answer
  // under way is dropped; otherwise ("Try again") one under way is left to finish. Says how the note
  // now stands, and `done` settles when the answer has landed or failed.
  async function startNote(e: Edition, key: string, renew: boolean): Promise<{ state: ReplyState | null; done: Promise<void> }> {
    const id = `${e.slug}:note:${key}`;
    const claim = await store.claimNote(e.slug, key, renew, new Date(Date.now() - STALE_MS));
    if (claim === "busy") return { state: "writing", done: Promise.resolve() };
    if (!claim) return { state: null, done: Promise.resolve() };
    if (await overLimit()) {
      drop(id);
      await store.limitNote(e.slug, key);
      return { state: "limit", done: Promise.resolve() };
    }
    const { attempt, note } = claim;
    const open = unanswered(note.turns);
    const done = run(
      id,
      async (signal) => {
        const cited = citedBy(e, note.where);
        const chunks = sourceChunks(e, note.where, await store.videos([...cited.videos, ...cited.topic]));
        const got = await ask(e.slug, key, signal, ROOM.note, (model) => ({
          system: noteSystem(model, e),
          schema: NOTE_SCHEMA,
          message: (n) => noteMessage(e, note, sourceText(chunks.slice(0, n))),
          chunks: chunks.map((c) => guess(c.text)),
        }));
        const read = readNoteAnswer(got.text, open);
        if (!read) throw new Error("the answer was not one JSON object with a reply");
        const from = note.turns.length - open;
        const turns: NoteTurn[] = note.turns.map((t, i) => {
          const fix = i >= from ? read.turns[i - from] : null;
          return fix ? { ...t, text: fix.text, fixes: fix.fixes } : t;
        });
        turns.push({ who: "ai", text: read.reply, at: new Date().toISOString(), model: got.model, costUsd: got.costUsd });
        signal.throwIfAborted();
        // Kept only if nothing was said, sent again or removed meanwhile.
        if (!(await store.answerNote(e.slug, key, attempt, turns, note.turns.length))) log(`[replies] ${id}: the answer was not wanted any more`);
      },
      () => store.failNote(e.slug, key, attempt),
    );
    return { state: "writing", done };
  }

  async function startReview(e: Edition, renew: boolean): Promise<{ state: ReplyState | null; done: Promise<void> }> {
    const id = `${e.slug}:review`;
    const claim = await store.claimReview(e.slug, renew, new Date(Date.now() - STALE_MS));
    if (claim === "busy") return { state: "writing", done: Promise.resolve() };
    if (!claim) return { state: null, done: Promise.resolve() };
    if (await overLimit()) {
      drop(id);
      await store.limitReview(e.slug);
      return { state: "limit", done: Promise.resolve() };
    }
    const { attempt, answers } = claim;
    const done = run(
      id,
      async (signal) => {
        const notes = (await store.notes(e)).map((n) => ({ where: n.where, quote: n.quote, turns: n.turns }));
        const got = await ask(e.slug, null, signal, ROOM.review, (model) => ({ system: reviewSystem(model, e), schema: REVIEW_SCHEMA, message: () => reviewMessage(answers, notes), chunks: [] }));
        const read = readReviewAnswer(got.text, answers);
        if (!read) throw new Error("the reply was not one JSON object with a reply");
        const fixed = read.fixed ? answers.map((a, i) => ({ ...a, text: read.fixed![i]! })) : answers;
        signal.throwIfAborted();
        if (!(await store.answerReview(e.slug, attempt, { reply: read.reply, answers: fixed, fixes: read.fixes, model: got.model, costUsd: got.costUsd }))) log(`[replies] ${id}: the reply was not wanted any more`);
      },
      () => store.failReview(e.slug, attempt),
    );
    return { state: "writing", done };
  }

  return { startNote, startReview, dropNote: (slug: string, key: string) => drop(`${slug}:note:${key}`) };
}

// Anthropic's list prices, as the report's writer is costed (providers/llm/pricing.ts).
function priceFromTable(model: string): Price | null {
  const input = claudeCostUsd(model, { input_tokens: 1_000_000, output_tokens: 0 });
  const output = claudeCostUsd(model, { input_tokens: 0, output_tokens: 1_000_000 });
  return input == null || output == null ? null : { input, output };
}
