import { test } from "node:test";
import assert from "node:assert/strict";
import type { NoteTurn, ReviewAnswer } from "../db/schema.js";
import type { Edition, EditionNote } from "../web/editions.js";
import type { WindowItem, WindowVideo } from "./gather.js";

// The model answers the editor's notes and review by itself (replies.ts, answer.ts), from the card's
// acceptance criteria: an answer starts the moment he sends, from the model recorded as the issue's
// writer (the default for Issue 01, or when the writer can no longer be called); it is given the issue,
// the passage, the thread and the source data nearest the passage, cut to the price of one reply;
// it records its model and cost; a failure, or two minutes with no answer, says so and can be tried
// again; saying more drops the answer under way; a removed note gets none; past the day's limit
// nothing is asked. Anthropic's API and the database are stand-ins here: nothing is spent.

process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { replier, stateOf, ModelGone, STALE_MS } = await import("./replies.js");
const { citedBy, sourceChunks, modelName, costLine, dollars, issueText, readNoteAnswer, NOTE_SCHEMA, REVIEW_SCHEMA } = await import("./answer.js");
const { fileEditions } = await import("../web/editions.js");
const { claudeCostUsd } = await import("../providers/llm/pricing.js");

const issue01 = fileEditions()[0]!;
// A draft written by the job: the same issue, kept in the database, its writer on record.
const draft: Edition = { ...structuredClone(issue01), slug: "2026-12-04", status: "draft", number: 0 };

// Every video of the issue, with many long rows, so that the source data is always more than fits.
const items = (v: string, n: number, extra: (i: number) => Partial<WindowItem> = () => ({})): WindowItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${v}-row-${i}`, section: i % 3 ? "argument" : "tool", name: `Point ${i} of ${v}`, said: `Point ${i}`, thing: null, role: null, kind: null, lab: null, tag: null, what: `What the video ${v} says at row ${i}: ${"a long explanation of the point, ".repeat(6)}`, context: `Around it: ${"more context ".repeat(10)}`, seconds: 30 * i, link: null, hidden: false, ...extra(i) }));
const videosOf = (e: Edition): WindowVideo[] =>
  e.corpus.map((c) => ({ publicId: c.publicId, youtubeId: c.youtubeId, title: c.title, channel: c.channel, beat: "news", publishedAt: c.publishedAt, durationSeconds: c.durationSeconds, summary: `What ${c.title} is about. ${"Summary. ".repeat(20)}`, pipelineVersion: "v1", costUsd: 0, items: items(c.publicId, 60) }));
// The rows the issue's links name, put into the stand-in videos, so that "the rows the passage cites" can be found.
function withCitedRows(e: Edition, videos: WindowVideo[]): WindowVideo[] {
  const byId = new Map(videos.map((v) => [v.publicId, v]));
  const all = JSON.stringify(e);
  for (const m of all.matchAll(/v:([a-z0-9]+)#item-([0-9a-f-]+)/g)) {
    const v = byId.get(m[1]!);
    if (v && !v.items.some((i) => i.id === m[2])) v.items.push({ ...v.items[0]!, id: m[2]!, name: `The cited row ${m[2]}`, what: `CITED ROW ${m[2]} says what the video argued.`, seconds: 999 });
  }
  return videos;
}
const VIDEOS = withCitedRows(issue01, videosOf(issue01));

// Anthropic's token count, stood in for: about three and a half characters a token.
const tokensOf = (...parts: string[]) => Math.ceil(parts.join("").length / 3.5);

type Row = NoteRow & { state: string | null; attempt: string | null; started: number | null };
type NoteRow = { where: string; quote: string; turns: NoteTurn[] };
type ReviewRow = { answers: ReviewAnswer[]; fixes: string[]; reply: string | null; model: string | null; costUsd: number | null; state: string | null; attempt: string | null; started: number | null };

// The database, stood in for, with the same rules as src/web/editionReplies.ts.
function memory(o: { writer?: Record<string, string> } = {}) {
  const notes = new Map<string, Row>();
  const reviews = new Map<string, ReviewRow>();
  const ledger = new Map<string, { edition: string; note: string | null; model: string; costUsd: number }>();
  let n = 0;
  const k = (slug: string, key: string) => `${slug}/${key}`;
  const his = (r: { turns: NoteTurn[] }) => r.turns.at(-1)?.who === "editor";
  const store = {
    noteRows: notes,
    reviews,
    ledger,
    async claimNote(slug: string, key: string, renew: boolean, staleBefore: Date) {
      const r = notes.get(k(slug, key));
      if (!r || !his(r)) return null;
      if (!renew && r.state === "writing" && r.started! >= staleBefore.getTime()) return "busy" as const;
      Object.assign(r, { state: "writing", attempt: `a${++n}`, started: Date.now() });
      return { attempt: r.attempt!, note: structuredClone({ where: r.where, quote: r.quote, turns: r.turns }) };
    },
    async limitNote(slug: string, key: string) {
      const r = notes.get(k(slug, key));
      if (r && his(r)) Object.assign(r, { state: "limit", attempt: null, started: null });
    },
    async answerNote(slug: string, key: string, attempt: string, turns: NoteTurn[], seen: number) {
      const r = notes.get(k(slug, key));
      if (!r || r.attempt !== attempt || r.turns.length !== seen) return false;
      Object.assign(r, { turns, state: null, attempt: null, started: null });
      return true;
    },
    async failNote(slug: string, key: string, attempt: string) {
      const r = notes.get(k(slug, key));
      if (r && r.attempt === attempt) r.state = "failed";
    },
    async claimReview(slug: string, renew: boolean, staleBefore: Date) {
      const r = reviews.get(slug);
      if (!r || r.reply) return null;
      if (!renew && r.state === "writing" && r.started! >= staleBefore.getTime()) return "busy" as const;
      Object.assign(r, { state: "writing", attempt: `a${++n}`, started: Date.now() });
      return { attempt: r.attempt!, answers: structuredClone(r.answers) };
    },
    async limitReview(slug: string) {
      const r = reviews.get(slug);
      if (r && !r.reply) Object.assign(r, { state: "limit", attempt: null });
    },
    async answerReview(slug: string, attempt: string, a: { reply: string; answers: ReviewAnswer[]; fixes: string[]; model: string; costUsd: number }) {
      const r = reviews.get(slug);
      if (!r || r.reply || r.attempt !== attempt) return false;
      Object.assign(r, a, { state: null, attempt: null });
      return true;
    },
    async failReview(slug: string, attempt: string) {
      const r = reviews.get(slug);
      if (r && r.attempt === attempt) r.state = "failed";
    },
    spentBefore: 0,
    async spent() {
      return store.spentBefore + [...ledger.values()].reduce((s, x) => s + x.costUsd, 0);
    },
    async spend(e: { edition: string; note: string | null; model: string; costUsd: number }) {
      const id = `c${++n}`;
      ledger.set(id, { ...e });
      return id;
    },
    async respend(id: string, costUsd: number) {
      ledger.get(id)!.costUsd = costUsd;
    },
    async writer(slug: string) {
      return o.writer?.[slug] ?? null;
    },
    async videos(ids: string[]) {
      return VIDEOS.filter((v) => ids.includes(v.publicId));
    },
    async notes(e: Edition): Promise<EditionNote[]> {
      return [...notes.entries()].filter(([id]) => id.startsWith(`${e.slug}/`)).map(([id, r]) => ({ id: id.split("/")[1]!, where: r.where, quote: r.quote, turns: r.turns }));
    },
  };
  return store;
}

type Asked = { model: string; system: string; message: string; maxTokens: number };
// Anthropic's API, stood in for. `answer` decides each answer; by default a reply that writes every
// token it is allowed (the most it could cost).
function fakeLlm(o: { answer?: (a: Asked, n: number) => Promise<string> | string; gone?: string[]; wait?: (a: Asked) => Promise<void> } = {}) {
  const asked: Asked[] = [];
  const llm = {
    asked,
    async count(r: { model: string; system: string; message: string; schema: object }) {
      if (o.gone?.includes(r.model)) throw new ModelGone(`no model ${r.model}`);
      return tokensOf(r.system, r.message, JSON.stringify(r.schema));
    },
    async ask(r: Asked & { schema: object; signal: AbortSignal }) {
      const a = { model: r.model, system: r.system, message: r.message, maxTokens: r.maxTokens };
      asked.push(a);
      await o.wait?.(a);
      if (r.signal.aborted) throw new Error("aborted");
      const text = o.answer ? await o.answer(a, asked.length) : JSON.stringify({ reply: `Answer ${asked.length}.`, turns: [] });
      return { text, usage: { input_tokens: tokensOf(r.system, r.message, JSON.stringify(r.schema)), output_tokens: r.maxTokens }, stop: "end_turn" };
    },
  };
  return llm;
}
const settings = (over: Partial<{ defaultModel: string; mostUsd: number; dailyUsd: number }> = {}) => () => ({ defaultModel: "claude-fable-5-2", mostUsd: 0.25, dailyUsd: 10, ...over });
const quiet = () => {};

// A note waiting for its answer, as the routes leave it once his words are saved.
const where = "thread:launches:body:0";
const quote = "Google’s Gemini 4 Carbon split people by task";
function noted(store: ReturnType<typeof memory>, slug: string, key: string, said: string[] = ["Says who?"], w = where, q = quote) {
  store.noteRows.set(`${slug}/${key}`, { where: w, quote: q, turns: said.map((text) => ({ who: "editor", text })), state: null, attempt: null, started: null });
}
const say = (store: ReturnType<typeof memory>, slug: string, key: string, text: string) => store.noteRows.get(`${slug}/${key}`)!.turns.push({ who: "editor", text });

test("the paragraph the price is tested on is one that links seven videos", () => {
  assert.ok((issue01.threads.find((t) => t.id === "launches")!.body[0]!.match(/v:[a-z0-9]+/g) ?? []).length >= 7);
  assert.ok(issue01.threads.find((t) => t.id === "launches")!.body[0]!.includes(quote));
});

test("1, 2: a new note is answered at once, in its thread, with nothing run by hand, on a draft and on Issue 01", async () => {
  for (const e of [draft, issue01]) {
    const store = memory({ writer: { "2026-12-04": "claude-opus-5-5" } });
    const llm = fakeLlm();
    const replies = replier({ store, llm, settings: settings(), log: quiet });
    noted(store, e.slug, "best");
    const started = await replies.startNote(e, "best", true);
    assert.equal(started.state, "writing");
    assert.equal(store.noteRows.get(`${e.slug}/best`)!.state, "writing");
    await started.done;
    const turns = store.noteRows.get(`${e.slug}/best`)!.turns;
    assert.deepEqual(turns.map((t) => t.who), ["editor", "ai"]);
    assert.equal(turns[0]!.text, "Says who?", "his words are kept");
    assert.equal(turns[1]!.text, "Answer 1.");
    assert.equal(store.noteRows.get(`${e.slug}/best`)!.state, null);
  }
});

test("7, 8: the draft's writer answers on the draft; Issue 01, with no writer, gets the default, and a new default answers there with no deploy", async () => {
  const store = memory({ writer: { "2026-12-04": "claude-opus-5-5" } });
  const llm = fakeLlm();
  let model = "claude-fable-5-2";
  const replies = replier({ store, llm, settings: () => settings({ defaultModel: model })(), log: quiet });
  noted(store, draft.slug, "a");
  noted(store, issue01.slug, "b");
  await (await replies.startNote(draft, "a", true)).done;
  await (await replies.startNote(issue01, "b", true)).done;
  assert.equal(store.noteRows.get(`${draft.slug}/a`)!.turns[1]!.model, "claude-opus-5-5");
  assert.equal(store.noteRows.get(`${issue01.slug}/b`)!.turns[1]!.model, "claude-fable-5-2");
  assert.match(llm.asked[0]!.system, /You are Claude Opus 5\.5\./);
  // The setting is read afresh for every reply.
  model = "claude-sonnet-5-5";
  say(store, issue01.slug, "b", "And another thing.");
  await (await replies.startNote(issue01, "b", true)).done;
  assert.equal(store.noteRows.get(`${issue01.slug}/b`)!.turns.at(-1)!.model, "claude-sonnet-5-5");
});

test("the default answers when the writer's model can no longer be called, or has no price to keep it under the cap", async () => {
  for (const writer of ["claude-retired-1", "claude-opus-5-5"]) {
    const store = memory({ writer: { "2026-12-04": writer } });
    const llm = fakeLlm({ gone: ["claude-opus-5-5"] });
    const replies = replier({ store, llm, settings: settings(), log: quiet });
    noted(store, draft.slug, "a");
    await (await replies.startNote(draft, "a", true)).done;
    assert.equal(store.noteRows.get(`${draft.slug}/a`)!.turns[1]!.model, "claude-fable-5-2", writer);
  }
});

test("3: a further turn gets a further answer, given every earlier turn", async () => {
  const store = memory();
  const llm = fakeLlm();
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, issue01.slug, "best");
  await (await replies.startNote(issue01, "best", true)).done;
  say(store, issue01.slug, "best", "But Theo disagreed.");
  await (await replies.startNote(issue01, "best", true)).done;
  const turns = store.noteRows.get(`${issue01.slug}/best`)!.turns;
  assert.deepEqual(turns.map((t) => t.text), ["Says who?", "Answer 1.", "But Theo disagreed.", "Answer 2."]);
  const told = llm.asked[1]!.message;
  for (const said of ["Jonathan: Says who?", "You: Answer 1.", "Jonathan (UNANSWERED): But Theo disagreed."]) assert.ok(told.includes(said), said);
});

test("the model is given the whole issue, the paragraph and phrase, then the cited rows, the same videos' other rows, then the topic's other videos", async () => {
  const store = memory();
  const llm = fakeLlm();
  const replies = replier({ store, llm, settings: settings({ mostUsd: 100 }), log: quiet });
  noted(store, issue01.slug, "best");
  await (await replies.startNote(issue01, "best", true)).done;
  const { system, message } = llm.asked[0]!;
  assert.ok(system.includes(issueText(issue01)), "the whole issue");
  assert.ok(message.includes(`"${quote}"`) && message.includes(`[${where}]`));
  const one = message.indexOf("THE ROWS THE PASSAGE CITES");
  const two = message.indexOf("THE OTHER ROWS OF THOSE VIDEOS");
  const three = message.indexOf("THE TOPIC'S OTHER VIDEOS");
  assert.ok(one > 0 && two > one && three > two, "in that order");
  // 5: the cited video's own row is there, word for word, for a disputed claim to be checked against.
  const cited = citedBy(issue01, where);
  assert.ok(cited.rows.length >= 7);
  for (const r of cited.rows) assert.ok(message.slice(one, two).includes(`CITED ROW ${r.itemId}`), r.itemId);
  // The topic's other videos are given by title, channel and summary alone.
  const other = issue01.threads.find((t) => t.id === "launches")!.videos.find((v) => !cited.videos.includes(v))!;
  assert.ok(message.slice(three).includes(`"video":"${other}"`));
  assert.ok(!message.slice(three).includes(`${other}-row-`));
});

test("the row behind a tool, a tip and a line under \"What was said\" is the first source the model is given", () => {
  const e = structuredClone(issue01);
  const v = VIDEOS.find((x) => x.publicId === e.tools[0]!.publicId)!;
  const tool = v.items.find((i) => i.section === "tool")!;
  e.tools[0]!.seconds = tool.seconds;
  e.tools[0]!.name = tool.name;
  assert.equal(sourceChunks(e, "tool:0", VIDEOS)[0]!.kind, 1);
  assert.ok(sourceChunks(e, "tool:0", VIDEOS)[0]!.text.includes(`"name":"${tool.name}"`));
  const voice = e.threads[0]!.voices[0]!;
  const row = VIDEOS.find((x) => x.publicId === voice.publicId)!.items.find((i) => i.seconds === Math.round(voice.seconds));
  if (row) assert.ok(sourceChunks(e, `thread:${e.threads[0]!.id}:voice:0`, VIDEOS)[0]!.text.includes(row.what.slice(0, 40)));
  const tip = e.tips[0]!;
  const at = VIDEOS.find((x) => x.publicId === tip.publicId)!.items.find((i) => i.seconds === Math.round(tip.seconds));
  if (at) assert.ok(sourceChunks(e, "tip:0", VIDEOS)[0]!.text.includes(at.what.slice(0, 40)));
});

test("9: no reply costs more than $0.25, for a note on a paragraph linking seven videos and for the review of an issue with many notes; the source data is cut, never the issue or the thread", async () => {
  const store = memory();
  const llm = fakeLlm();
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  // A long thread first.
  noted(store, issue01.slug, "best", Array.from({ length: 6 }, (_, i) => `Turn ${i}: ${"I am not convinced by this at all. ".repeat(20)}`));
  await (await replies.startNote(issue01, "best", true)).done;
  // Many notes on the issue, every one argued, and the review.
  for (let i = 0; i < 30; i++) {
    noted(store, issue01.slug, `n${i}`, [`Note ${i}: ${"why is this here? ".repeat(30)}`]);
    store.noteRows.get(`${issue01.slug}/n${i}`)!.turns.push({ who: "ai", text: "Because. ".repeat(60) });
  }
  store.reviews.set(issue01.slug, { answers: [{ q: "Overall?", rating: 2, text: "" }, { q: "Use?", rating: 2, text: "" }, { q: "Most useful?", text: "The plan. ".repeat(100) }, { q: "Next?", text: "Less news. ".repeat(100) }], fixes: [], reply: null, model: null, costUsd: null, state: null, attempt: null, started: null });
  await (await replies.startReview(issue01, true)).done;
  assert.equal(llm.asked.length, 2);
  // The stand-in bills every token the prompt counts and every token the answer was allowed: the most it could cost.
  for (const [i, a] of llm.asked.entries()) {
    const usd = claudeCostUsd(a.model, { input_tokens: tokensOf(a.system, a.message, JSON.stringify(i ? REVIEW_SCHEMA : NOTE_SCHEMA)), output_tokens: a.maxTokens })!;
    assert.ok(usd <= 0.25, `call ${i} could cost $${usd.toFixed(3)}`);
  }
  const ledger = [...store.ledger.values()];
  assert.ok(ledger.every((x) => x.costUsd > 0.15 && x.costUsd <= 0.25), JSON.stringify(ledger));
  // Cut: the cited rows are in, the topic's other videos did not all fit; the thread is whole.
  const note = llm.asked[0]!.message;
  assert.ok(note.includes("THE ROWS THE PASSAGE CITES"));
  assert.ok(!note.includes("THE TOPIC'S OTHER VIDEOS"), "cut before the topic's other videos");
  for (let i = 0; i < 6; i++) assert.ok(note.includes(`Turn ${i}:`));
  assert.ok(llm.asked[0]!.system.includes(issueText(issue01)));
  // The review is given his answers and every note with its exchange.
  for (let i = 0; i < 30; i++) assert.ok(llm.asked[1]!.message.includes(`Note ${i}:`));
  assert.ok(llm.asked[1]!.message.includes("Less news."));
  // Each reply records its model and its cost, never above the cap.
  assert.ok(store.noteRows.get(`${issue01.slug}/best`)!.turns.at(-1)!.costUsd! <= 0.25);
  assert.ok(store.reviews.get(issue01.slug)!.costUsd! <= 0.25);
  assert.equal(store.reviews.get(issue01.slug)!.model, "claude-fable-5-2");
});

test("4: the review's reply lands at the foot of the issue, with his answers' typos put right and the fixes listed", async () => {
  const store = memory();
  const llm = fakeLlm({ answer: () => JSON.stringify({ reply: "You asked what jagged meant three times.\n\nNext issue explains every term.", fixed: ["", "", "The plan", "Less news, more pragmatic"], fixes: ['"pragmattic" to "pragmatic"'] }) });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, draft.slug, "jagged", ["What does jagged mean?"]);
  store.reviews.set(draft.slug, { answers: [{ q: "Overall?", rating: 2, text: "" }, { q: "Use?", rating: 3, text: "" }, { q: "Most useful?", text: "The plan" }, { q: "Next?", text: "Less news, more pragmattic" }], fixes: [], reply: null, model: null, costUsd: null, state: null, attempt: null, started: null });
  await (await replies.startReview(draft, true)).done;
  assert.ok(llm.asked[0]!.message.includes("What does jagged mean?"), "it is given the notes argued on the issue");
  const r = store.reviews.get(draft.slug)!;
  assert.match(r.reply!, /jagged/);
  assert.equal(r.answers[3]!.text, "Less news, more pragmatic");
  assert.equal(r.answers[0]!.rating, 2);
  assert.deepEqual(r.fixes, ['"pragmattic" to "pragmatic"']);
});

test("6: a turn with an obvious typo is shown corrected, with the fix kept on that turn", async () => {
  const store = memory();
  const llm = fakeLlm({ answer: () => JSON.stringify({ reply: "Fair.", turns: [{ text: "This makes me want more.", fixes: ['"makes we want" to "makes me want"'] }] }) });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, issue01.slug, "best", ["This makes we want more."]);
  await (await replies.startNote(issue01, "best", true)).done;
  const t = store.noteRows.get(`${issue01.slug}/best`)!.turns[0]!;
  assert.equal(t.text, "This makes me want more.");
  assert.deepEqual(t.fixes, ['"makes we want" to "makes me want"']);
  // A turn with nothing to fix is left exactly as it was.
  assert.deepEqual(readNoteAnswer(JSON.stringify({ reply: "Ok.", turns: [{ text: "Hm", fixes: [] }] }), 1)!.turns, [null]);
});

test("10: with the API failing the note says the reply failed, his words intact; Try again then answers", async () => {
  const store = memory();
  let fail = true;
  const llm = fakeLlm({ answer: () => (fail ? Promise.reject(new Error("overloaded")) : JSON.stringify({ reply: "Now answered.", turns: [] })) });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, draft.slug, "best");
  await (await replies.startNote(draft, "best", true)).done;
  const row = store.noteRows.get(`${draft.slug}/best`)!;
  assert.equal(row.state, "failed");
  assert.deepEqual(row.turns, [{ who: "editor", text: "Says who?" }]);
  assert.equal(stateOf({ waiting: true, replyState: row.state, replyStartedAt: null }), "failed");
  // Nothing was spent on a call that never answered.
  assert.equal([...store.ledger.values()][0]!.costUsd, 0);
  fail = false;
  const again = await replies.startNote(draft, "best", false);
  assert.equal(again.state, "writing");
  await again.done;
  assert.equal(row.turns.at(-1)!.text, "Now answered.");
  assert.equal(row.state, null);
});

test("two minutes with no answer is a failure", async () => {
  const store = memory();
  const llm = fakeLlm({ wait: () => new Promise((r) => setTimeout(r, 80)) });
  const replies = replier({ store, llm, settings: settings(), giveUpMs: 20, log: quiet });
  noted(store, draft.slug, "best");
  await (await replies.startNote(draft, "best", true)).done;
  assert.equal(store.noteRows.get(`${draft.slug}/best`)!.state, "failed");
  assert.equal(store.noteRows.get(`${draft.slug}/best`)!.turns.length, 1);
});

test("12: a note left waiting with nothing being written (sent before this, or cut off by a restart) shows as left waiting, and Try again answers it", async () => {
  const now = Date.now();
  assert.equal(stateOf({ waiting: true, replyState: null, replyStartedAt: null }, now), "stuck");
  assert.equal(stateOf({ waiting: true, replyState: "writing", replyStartedAt: new Date(now - STALE_MS - 1) }, now), "stuck");
  assert.equal(stateOf({ waiting: true, replyState: "writing", replyStartedAt: new Date(now - 5000) }, now), "writing");
  assert.equal(stateOf({ waiting: false, replyState: "failed", replyStartedAt: null }, now), null);
  const store = memory();
  const replies = replier({ store, llm: fakeLlm(), settings: settings(), log: quiet });
  noted(store, issue01.slug, "old");
  // Cut off by a restart: marked as being written, long ago.
  Object.assign(store.noteRows.get(`${issue01.slug}/old`)!, { state: "writing", attempt: "gone", started: now - STALE_MS - 1000 });
  const again = await replies.startNote(issue01, "old", false);
  assert.equal(again.state, "writing");
  await again.done;
  assert.equal(store.noteRows.get(`${issue01.slug}/old`)!.turns.length, 2);
});

test("13: Try again pressed twice quickly starts one answer; two turns in quick succession leave exactly one answer, after the last", async () => {
  {
    const store = memory();
    const llm = fakeLlm({ wait: () => new Promise((r) => setTimeout(r, 30)) });
    const replies = replier({ store, llm, settings: settings(), log: quiet });
    noted(store, draft.slug, "best");
    store.noteRows.get(`${draft.slug}/best`)!.state = "failed";
    const [one, two] = await Promise.all([replies.startNote(draft, "best", false), replies.startNote(draft, "best", false)]);
    assert.deepEqual([one.state, two.state], ["writing", "writing"]);
    await Promise.all([one.done, two.done]);
    assert.equal(llm.asked.length, 1);
    assert.deepEqual(store.noteRows.get(`${draft.slug}/best`)!.turns.map((t) => t.who), ["editor", "ai"]);
  }
  {
    const store = memory();
    const llm = fakeLlm({ wait: () => new Promise((r) => setTimeout(r, 30)) });
    const replies = replier({ store, llm, settings: settings(), log: quiet });
    noted(store, draft.slug, "best");
    const first = await replies.startNote(draft, "best", true);
    say(store, draft.slug, "best", "And also this.");
    const second = await replies.startNote(draft, "best", true);
    await Promise.all([first.done, second.done]);
    const turns = store.noteRows.get(`${draft.slug}/best`)!.turns;
    assert.deepEqual(turns.map((t) => t.who), ["editor", "editor", "ai"]);
    assert.ok(llm.asked.at(-1)!.message.includes("Jonathan (UNANSWERED): Says who?") && llm.asked.at(-1)!.message.includes("Jonathan (UNANSWERED): And also this."), "the answer is to the whole thread");
  }
});

test("sending the review again drops the reply being written and starts one to the new answers", async () => {
  const store = memory();
  const llm = fakeLlm({ wait: () => new Promise((r) => setTimeout(r, 30)), answer: (a) => JSON.stringify({ reply: a.message.includes("Second answers") ? "To the second." : "To the first.", fixed: ["", "", "", ""], fixes: [] }) });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  const answers = (t: string): ReviewAnswer[] => [{ q: "1", rating: 3, text: "" }, { q: "2", rating: 3, text: "" }, { q: "3", text: t }, { q: "4", text: "x" }];
  store.reviews.set(draft.slug, { answers: answers("First answers"), fixes: [], reply: null, model: null, costUsd: null, state: null, attempt: null, started: null });
  const first = await replies.startReview(draft, true);
  store.reviews.get(draft.slug)!.answers = answers("Second answers");
  const second = await replies.startReview(draft, true);
  await Promise.all([first.done, second.done]);
  assert.equal(store.reviews.get(draft.slug)!.reply, "To the second.");
});

test("a note he removes gets no answer", async () => {
  const store = memory();
  let started!: () => void;
  const begun = new Promise<void>((r) => (started = r));
  const llm = fakeLlm({ wait: () => (started(), new Promise((r) => setTimeout(r, 30))) });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, draft.slug, "best");
  const run = await replies.startNote(draft, "best", true);
  await begun;
  store.noteRows.delete(`${draft.slug}/best`);
  replies.dropNote(draft.slug, "best");
  await run.done;
  assert.equal(store.noteRows.has(`${draft.slug}/best`), false);
});

test("14: past the day's limit a new note is saved and not answered, and says why; Try again at the limit leaves it so", async () => {
  const store = memory();
  store.spentBefore = 10.02;
  const llm = fakeLlm();
  const replies = replier({ store, llm, settings: settings({ dailyUsd: 10 }), log: quiet });
  noted(store, draft.slug, "best");
  assert.equal((await replies.startNote(draft, "best", true)).state, "limit");
  assert.equal(store.noteRows.get(`${draft.slug}/best`)!.state, "limit");
  assert.equal((await replies.startNote(draft, "best", false)).state, "limit");
  assert.equal(llm.asked.length, 0);
  assert.deepEqual(store.noteRows.get(`${draft.slug}/best`)!.turns, [{ who: "editor", text: "Says who?" }]);
  store.reviews.set(draft.slug, { answers: [{ q: "1", text: "x" }], fixes: [], reply: null, model: null, costUsd: null, state: null, attempt: null, started: null });
  assert.equal((await replies.startReview(draft, true)).state, "limit");
  assert.equal(store.reviews.get(draft.slug)!.state, "limit");
  // The limit raised (a Heroku setting), Try again answers.
  const raised = replier({ store, llm, settings: settings({ dailyUsd: 20 }), log: quiet });
  await (await raised.startNote(draft, "best", false)).done;
  assert.equal(store.noteRows.get(`${draft.slug}/best`)!.turns.length, 2);
});

test("a call under way counts against the day's limit at the most it may cost", async () => {
  const store = memory();
  store.spentBefore = 9.9;
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const llm = fakeLlm({ wait: () => hold });
  const replies = replier({ store, llm, settings: settings(), log: quiet });
  noted(store, draft.slug, "a");
  noted(store, draft.slug, "b");
  const a = await replies.startNote(draft, "a", true);
  while (!llm.asked.length) await new Promise((r) => setTimeout(r, 1));
  assert.equal((await replies.startNote(draft, "b", true)).state, "limit");
  release();
  await a.done;
});

test("15: the issue is not changed by any reply", async () => {
  const before = JSON.stringify(draft);
  const store = memory();
  const replies = replier({ store, llm: fakeLlm(), settings: settings(), log: quiet });
  noted(store, draft.slug, "best");
  await (await replies.startNote(draft, "best", true)).done;
  store.reviews.set(draft.slug, { answers: [{ q: "1", text: "x" }], fixes: [], reply: null, model: null, costUsd: null, state: null, attempt: null, started: null });
  await (await replies.startReview(draft, true)).done;
  assert.equal(JSON.stringify(draft), before);
});

test("the model is named as the site names it, and the cost to the cent", () => {
  assert.equal(modelName("claude-fable-5-2"), "Claude Fable 5.2");
  assert.equal(modelName("claude-opus-5-5"), "Claude Opus 5.5");
  assert.equal(modelName("claude-fable-5"), "Claude Fable 5");
  assert.equal(costLine(0.19), "$0.19");
  assert.equal(costLine(0.2149), "$0.21");
  assert.equal(costLine(0.004), "under $0.01");
  assert.equal(dollars(10), "$10");
  assert.equal(dollars(7.5), "$7.50");
});
