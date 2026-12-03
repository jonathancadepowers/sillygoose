import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findChapters } from "./chapters.js";
import type { LlmProvider, StructuredRequest, StructuredResponse } from "../providers/llm/types.js";

// Chapters, from the card's acceptance criteria, as the analysis finds them:
// the maker's list always wins (3 and 5 fall back to ours only without one),
// a video under three minutes gets none of ours (6), ours keep YouTube's rules
// (3), and a failed call is left for the analysis to carry on without (11).
// The model is a stand-in that records what it was asked.

type Answer = { timestamp: string; title: string }[];
function model(answer: Answer | Error) {
  const asked: string[] = [];
  const llm = {
    name: "stand-in",
    model: "stand-in",
    async generateStructured<T>(req: StructuredRequest<T>): Promise<StructuredResponse<T>> {
      asked.push(req.user);
      if (answer instanceof Error) throw answer;
      return { data: { chapters: answer } as T, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15, searchQueries: 0 }, model: "stand-in", raw: "", sources: [] };
    },
    async streamJson() {
      throw new Error("not used");
    },
    async embed() {
      throw new Error("not used");
    },
  } as unknown as LlmProvider;
  return { llm, asked };
}
const ours: Answer = [
  { timestamp: "0:00:00", title: "Opening" },
  { timestamp: "0:01:10", title: "The middle part" },
  { timestamp: "0:02:20", title: "Wrapping up" },
];
const durations = (list: { seconds: number }[], end: number) => list.map((c, i) => (list[i + 1]?.seconds ?? end) - c.seconds);

test("a video just under three minutes with no list of its own gets no chapters and no model call", async () => {
  const { llm, asked } = model(ours);
  const found = await findChapters({ llm, user: "the request", description: "No chapters here.", duration: 179 });
  assert.equal(found.chapters, null);
  assert.equal(asked.length, 0, "the model is never asked");
});

test("at three minutes exactly, a video with no list gets ours, from the analysis's own request", async () => {
  const { llm, asked } = model(ours);
  const found = await findChapters({ llm, user: "TITLE, DESCRIPTION AND TRANSCRIPT", description: "", duration: 180 });
  assert.equal(asked.length, 1);
  assert.ok(asked[0]!.startsWith("TITLE, DESCRIPTION AND TRANSCRIPT"), "the same request the analysis reads");
  assert.deepEqual(found.chapters?.map((c) => c.seconds), [0, 70, 140]);
});

test("a short video's own YouTube chapters always show, and the model is not asked", async () => {
  const { llm, asked } = model(ours);
  const description = "A quick one.\n\n0:00 Hello\n0:40 The trick\n1:20 Goodbye";
  const found = await findChapters({ llm, user: "x", description, duration: 100 });
  assert.equal(asked.length, 0);
  assert.deepEqual(found.chapters, [
    { seconds: 0, title: "Hello" },
    { seconds: 40, title: "The trick" },
    { seconds: 80, title: "Goodbye" },
  ]);
});

test("a maker's list that breaks YouTube's rules gives way to ours", async () => {
  // Starts at 0:05 rather than 0:00.
  const late = model(ours);
  const found = await findChapters({ llm: late.llm, user: "x", description: "0:05 Intro\n1:00 Part\n2:00 End", duration: 300 });
  assert.equal(late.asked.length, 1, "ours are asked for");
  assert.deepEqual(found.chapters?.map((c) => c.title), ["Opening", "The middle part", "Wrapping up"]);
});

test("ours start at 0:00, rise, last at least ten seconds each, and the last runs to the end", async () => {
  const { llm } = model([
    { timestamp: "0:00:04", title: "Late first" },
    { timestamp: "0:00:09", title: "Too soon after" },
    { timestamp: "0:01:30", title: "Second" },
    { timestamp: "0:03:00", title: "Third" },
    { timestamp: "0:04:55", title: "Five seconds before the end" },
  ]);
  const found = await findChapters({ llm, user: "x", description: null, duration: 300 });
  const list = found.chapters!;
  assert.equal(list[0]!.seconds, 0);
  assert.ok(list.length >= 3);
  for (let i = 1; i < list.length; i++) assert.ok(list[i]!.seconds > list[i - 1]!.seconds, "starts go up");
  for (const d of durations(list, 300)) assert.ok(d >= 10, `each lasts at least 10 s, not ${d}`);
  assert.ok(!list.some((c) => c.title === "Five seconds before the end"), "a chapter shorter than 10 s at the end is not kept");
});

test("when the model gives fewer than three usable chapters, the video has none rather than a broken list", async () => {
  const { llm } = model([
    { timestamp: "0:00:00", title: "Only" },
    { timestamp: "0:02:00", title: "Two" },
  ]);
  const found = await findChapters({ llm, user: "x", description: null, duration: 400 });
  assert.equal(found.chapters, null);
});

test("a failed call is thrown to the analysis, which carries on without chapters", async () => {
  const { llm } = model(new Error("the model is down"));
  await assert.rejects(findChapters({ llm, user: "x", description: null, duration: 400 }), /the model is down/);
});

test("the chapters migration runs after the persona chips' on a database that already has them", () => {
  const root = join(import.meta.dirname, "..", "..", "drizzle");
  const journal = JSON.parse(readFileSync(join(root, "meta", "_journal.json"), "utf8")) as { entries: { idx: number; when: number; tag: string }[] };
  const personas = journal.entries.find((e) => e.tag.endsWith("_personas"))!;
  const chapters = journal.entries.find((e) => e.tag.endsWith("_chapters"))!;
  assert.ok(personas && chapters);
  assert.ok(chapters.idx > personas.idx, "after it in the list");
  assert.ok(chapters.when > personas.when, "and later in time, so the migrator does not pass over it");
  for (let i = 1; i < journal.entries.length; i++) assert.ok(journal.entries[i]!.when > journal.entries[i - 1]!.when, `${journal.entries[i]!.tag} is later than the one before`);
  const sql = readFileSync(join(root, `${chapters.tag}.sql`), "utf8");
  assert.match(sql, /ALTER TABLE "analyses" ADD COLUMN "chapters" jsonb/);
  assert.ok(!/NOT NULL/i.test(sql), "older analyses are left without chapters");
});
