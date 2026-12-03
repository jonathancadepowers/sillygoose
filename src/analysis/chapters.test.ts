import { test } from "node:test";
import assert from "node:assert/strict";
import { descriptionChapters, findChapters, settleChapters, validChapters } from "./chapters.js";
import type { LlmProvider } from "../providers/llm/index.js";

// Real descriptions, as their makers wrote them (trimmed around the lists).
const DATABRICKS = `(0:00) Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source
(8:50) Is AGI Already Here? Why Enterprise AI Is Falling Behind
(22:04) Live Demo: How Databricks Uses Agentic AI For Efficiency
(38:25) Databricks IPO: The Case for Staying Private
(44:02) RSI, Cyber Risk & the Doom Debate

Thanks to our partner for making this possible:
Follow on X:
https://x.com/theallinpod`;

const UIPATH = `Not every step in an automation needs a general purpose LLM.

Timestamps:
0:00 - Introduction
1:16 - Deterministic automation and focused decisions
3:10 - System 1 and System 2 in Maestro Flow
4:07 - Live account fraud investigation
7:42 - Reranking and hill climbing
10:14 - Tournament reranking
11:54 - Email classification and routing
15:08 - Try Maestro Flow`;

test("a maker's chapters are read word for word, whatever the format", () => {
  assert.deepEqual(descriptionChapters(DATABRICKS, 3726), [
    { seconds: 0, title: "Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source" },
    { seconds: 530, title: "Is AGI Already Here? Why Enterprise AI Is Falling Behind" },
    { seconds: 1324, title: "Live Demo: How Databricks Uses Agentic AI For Efficiency" },
    { seconds: 2305, title: "Databricks IPO: The Case for Staying Private" },
    { seconds: 2642, title: "RSI, Cyber Risk & the Doom Debate" },
  ]);
  const ui = descriptionChapters(UIPATH, 943)!;
  assert.equal(ui.length, 8);
  assert.deepEqual(ui[3], { seconds: 247, title: "Live account fraud investigation" });
  assert.deepEqual(ui[7], { seconds: 908, title: "Try Maestro Flow" });
});

test("hours, two-digit minutes, brackets and a time after the title are all read", () => {
  const d = "00:00 Intro\n[05:30] Setup\nThe demo - 1:02:05\n1:10:00 | Q&A";
  assert.deepEqual(descriptionChapters(d, 4500), [
    { seconds: 0, title: "Intro" },
    { seconds: 330, title: "Setup" },
    { seconds: 3725, title: "The demo" },
    { seconds: 4200, title: "Q&A" },
  ]);
});

test("a list YouTube would not show as chapters is not used", () => {
  // Does not start at 0:00.
  assert.equal(descriptionChapters("0:12 Intro\n2:00 Middle\n5:00 End", 600), null);
  // Only two.
  assert.equal(descriptionChapters("0:00 Intro\n2:00 End", 600), null);
  // A chapter under ten seconds.
  assert.equal(descriptionChapters("0:00 Intro\n0:05 Oops\n5:00 End", 600), null);
  // The last one under ten seconds long, as YouTube would refuse it.
  assert.equal(descriptionChapters("0:00 Intro\n2:00 Middle\n4:00 More\n9:55 End", 600), null);
  // No times at all.
  assert.equal(descriptionChapters("Just a description.\nhttps://example.com", 600), null);
  assert.equal(descriptionChapters(null, 600), null);
});

test("chapters past the length we know are dropped, the rest kept", () => {
  assert.deepEqual(
    descriptionChapters("0:00 Intro\n1:00 Two\n2:00 Three\n9:00 Past the end", 400)?.map((c) => c.seconds),
    [0, 60, 120],
  );
});

test("the list stops where the times stop going up", () => {
  const d = "0:00 Intro\n1:00 Two\n2:00 Three\n\nSee also my talk at 0:45 from last year";
  assert.deepEqual(
    descriptionChapters(d, 600)?.map((c) => c.seconds),
    [0, 60, 120],
  );
});

test("the model's chapters are made sound: in order, from 0:00, none too short", () => {
  const got = settleChapters(
    [
      { timestamp: "0:02:30", title: "The demo" },
      { timestamp: "0:00:25", title: "Welcome" },
      { timestamp: "0:02:35", title: "Too close" },
      { timestamp: "nonsense", title: "Unreadable" },
      { timestamp: "0:05:00", title: "  Questions   and answers " },
      { timestamp: "0:09:55", title: "At the very end" },
    ],
    600,
  );
  assert.deepEqual(got, [
    { seconds: 0, title: "Welcome" },
    { seconds: 150, title: "The demo" },
    { seconds: 300, title: "Questions and answers" },
  ]);
  assert.ok(validChapters(got!, 600));
  assert.equal(settleChapters([{ timestamp: "0:00:00", title: "All of it" }], 600), null);
});

const fakeLlm = (chapters: { timestamp: string; title: string }[], calls: string[]): LlmProvider =>
  ({
    name: "fake",
    model: "fake",
    async generateStructured(req: { user: string }) {
      calls.push(req.user);
      return { data: { chapters }, usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2, searchQueries: 0 }, model: "fake", raw: "", sources: [] };
    },
  }) as unknown as LlmProvider;

test("YouTube's chapters win; the model is asked only when there are none, and never for a short video", async () => {
  const calls: string[] = [];
  const llm = fakeLlm(
    [
      { timestamp: "0:00:00", title: "Opening" },
      { timestamp: "0:01:40", title: "Middle" },
      { timestamp: "0:04:10", title: "Close" },
    ],
    calls,
  );
  const fromYouTube = await findChapters({ llm, user: "u", description: UIPATH, duration: 943 });
  assert.equal(fromYouTube.from, "youtube");
  assert.equal(calls.length, 0);

  const own = await findChapters({ llm, user: "u", description: "no list here", duration: 413 });
  assert.equal(own.from, "model");
  assert.deepEqual(own.chapters?.map((c) => c.seconds), [0, 100, 250]);
  assert.equal(calls.length, 1);

  const short = await findChapters({ llm, user: "u", description: "no list here", duration: 65 });
  assert.equal(short.chapters, null);
  assert.equal(calls.length, 1);

  // A short video still shows its maker's chapters.
  const shortWithList = await findChapters({ llm, user: "u", description: "0:00 A\n0:30 B\n1:00 C", duration: 100 });
  assert.equal(shortWithList.from, "youtube");
});
