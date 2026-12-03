import { test } from "node:test";
import assert from "node:assert/strict";
import { descriptionChapters, findChapters, settleChapters } from "./chapters.js";
import type { LlmProvider } from "../providers/llm/index.js";
import type { Chapter } from "../db/schema.js";

// The chapters a video gets, checked against the card's acceptance criteria:
// the maker's YouTube chapters exactly when the description holds a list
// YouTube would accept, our own otherwise (never for a video under three
// minutes), and our own always following YouTube's rules.

const USAGE = { inputTokens: 10, outputTokens: 5, totalTokens: 15, searchQueries: 0 };

// A stand-in for the model: answers every request with `chapters` and counts the requests.
function fakeLlm(chapters: { timestamp: string; title: string }[] | Error) {
  const calls: string[] = [];
  const llm = {
    async generateStructured(req: { user: string }) {
      calls.push(req.user);
      if (chapters instanceof Error) throw chapters;
      return { data: { chapters }, usage: USAGE, model: "fake", sources: [] };
    },
  } as unknown as LlmProvider;
  return { llm, calls };
}

// YouTube's rules, as the spec states them: the first at 0:00, at least 3,
// starts going up, each (the last up to the end) at least ten seconds long.
function followsYouTubeRules(list: Chapter[], duration: number): void {
  assert.ok(list.length >= 3, `at least three chapters, got ${list.length}`);
  assert.equal(list[0]!.seconds, 0, "the first starts at 0:00");
  for (let i = 0; i < list.length; i++) {
    const end = i + 1 < list.length ? list[i + 1]!.seconds : duration;
    assert.ok(end - list[i]!.seconds >= 10, `chapter ${i + 1} lasts at least ten seconds`);
    assert.ok(list[i]!.title.trim().length > 0, `chapter ${i + 1} has a name`);
  }
}

const DATABRICKS = `Ali Ghodsi, co-founder and CEO of Databricks, joins the show.

Chapters:
(0:00) Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source
(8:50) Is AGI Already Here? Why Enterprise AI Is Falling Behind
(22:04) Live Demo: How Databricks Uses Agentic AI For Efficiency
(38:25) Databricks IPO: The Case for Staying Private
(44:02) RSI, Cyber Risk & the Doom Debate

Follow us on X: https://x.com/example`;

test("criterion 2: the Databricks description gives its five chapters, times and titles exactly", () => {
  assert.deepEqual(descriptionChapters(DATABRICKS, 3726), [
    { seconds: 0, title: "Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source" },
    { seconds: 530, title: "Is AGI Already Here? Why Enterprise AI Is Falling Behind" },
    { seconds: 1324, title: "Live Demo: How Databricks Uses Agentic AI For Efficiency" },
    { seconds: 2305, title: "Databricks IPO: The Case for Staying Private" },
    { seconds: 2642, title: "RSI, Cyber Risk & the Doom Debate" },
  ]);
});

test("criterion 1: the ways makers write a valid list are all read exactly, title for title", () => {
  const cases: [string, string, number, Chapter[]][] = [
    ["dash", "Intro text\n\nTimestamps:\n0:00 - Introduction\n1:16 - Deterministic automation and focused decisions\n3:10 - System 1 and System 2 in Maestro Flow", 943, [
      { seconds: 0, title: "Introduction" },
      { seconds: 76, title: "Deterministic automation and focused decisions" },
      { seconds: 190, title: "System 1 and System 2 in Maestro Flow" },
    ]],
    ["bare", "0:00 Plato’s Key intro\n1:00 Platonic representation\n2:26 How AI retrieves info", 1050, [
      { seconds: 0, title: "Plato’s Key intro" },
      { seconds: 60, title: "Platonic representation" },
      { seconds: 146, title: "How AI retrieves info" },
    ]],
    ["square brackets", "[0:00] How to use Obsidian as a backend (not a second brain)\n[0:49] Is Obsidian just text files? Yes, and that's the point\n[2:16] What is an AGENTS.md file? (Claude Code, Codex)", 505, [
      { seconds: 0, title: "How to use Obsidian as a backend (not a second brain)" },
      { seconds: 49, title: "Is Obsidian just text files? Yes, and that's the point" },
      { seconds: 136, title: "What is an AGENTS.md file? (Claude Code, Codex)" },
    ]],
    ["two-digit minutes and hours", "00:00 Claude vs the Thanksgiving turkey\n1:30 Leopold Aschenbrenner's leaked investor letter\n17:08 Our AI timelines\n1:02:03 Wrap", 3800, [
      { seconds: 0, title: "Claude vs the Thanksgiving turkey" },
      { seconds: 90, title: "Leopold Aschenbrenner's leaked investor letter" },
      { seconds: 1028, title: "Our AI timelines" },
      { seconds: 3723, title: "Wrap" },
    ]],
    ["h:mm:ss with an en dash", "0:00:00 – AI is already speeding up AI progress\n0:02:03 – Math is a preview\n0:11:10 – Automating the best researchers", 2666, [
      { seconds: 0, title: "AI is already speeding up AI progress" },
      { seconds: 123, title: "Math is a preview" },
      { seconds: 670, title: "Automating the best researchers" },
    ]],
    ["Windows line ends", "00:00 - Intro\r\n00:52 - Why use Claude Code\r\n01:30 - Feature 1\r\n", 1026, [
      { seconds: 0, title: "Intro" },
      { seconds: 52, title: "Why use Claude Code" },
      { seconds: 90, title: "Feature 1" },
    ]],
  ];
  for (const [name, text, duration, want] of cases) assert.deepEqual(descriptionChapters(text, duration), want, name);
});

test("criterion 5: a list YouTube would refuse is not used", () => {
  const refused: [string, string, number][] = [
    ["the first is not 0:00", "0:15 Intro\n1:00 Middle\n2:00 End", 600],
    ["only two", "0:00 Intro\n5:00 The rest", 600],
    ["a chapter shorter than ten seconds", "0:00 Intro\n1:00 Middle\n1:06 Blink\n2:00 End", 600],
    ["no times at all", "Just a description with a link https://example.com", 600],
    ["nothing", "", 600],
  ];
  for (const [name, text, duration] of refused) assert.equal(descriptionChapters(text, duration), null, name);
  assert.equal(descriptionChapters(null, 600), null);
});

test("criterion 5: a list whose last chapter is under ten seconds long is not used either", () => {
  // 0:00, 1:00, 2:00 and 9:55 in a ten-minute video: the last runs five seconds.
  const text = "0:00 Intro\n1:00 Middle\n2:00 More\n9:55 Bye";
  const got = descriptionChapters(text, 600);
  assert.equal(got, null, `YouTube would not show this list, but it was read as ${JSON.stringify(got)}`);
});

test("criteria 1 and 5: a last chapter of exactly ten seconds is allowed, and nine is not", () => {
  const ten = descriptionChapters("0:00 Intro\n1:00 Middle\n2:00 More\n9:50 Bye", 600);
  assert.deepEqual(
    ten?.map((c) => [c.seconds, c.title]),
    [[0, "Intro"], [60, "Middle"], [120, "More"], [590, "Bye"]],
  );
  assert.equal(descriptionChapters("0:00 Intro\n1:00 Middle\n2:00 More\n9:51 Bye", 600), null);
});

test("criterion 5: a middle chapter of nine seconds spoils the whole list, wherever it sits", () => {
  for (const text of [
    "0:00 Intro\n0:09 Too short\n2:00 More\n5:00 End",
    "0:00 Intro\n2:00 More\n2:09 Too short\n5:00 End",
  ]) {
    assert.equal(descriptionChapters(text, 600), null, text);
  }
});

test("criteria 1 and 5: the model is asked only when the description has no valid list", async () => {
  const valid = fakeLlm([{ timestamp: "0:00:00", title: "Should not be used" }]);
  const a = await findChapters({ llm: valid.llm, user: "transcript", description: DATABRICKS, duration: 3726 });
  assert.equal(valid.calls.length, 0, "no model call for a video with YouTube chapters");
  assert.equal(a.chapters?.length, 5);
  assert.equal(a.chapters?.[1]?.title, "Is AGI Already Here? Why Enterprise AI Is Falling Behind");

  const ours = [
    { timestamp: "0:00:00", title: "Opening" },
    { timestamp: "0:02:30", title: "The main idea" },
    { timestamp: "0:06:10", title: "Closing" },
  ];
  const invalid = fakeLlm(ours);
  const b = await findChapters({ llm: invalid.llm, user: "transcript", description: "0:15 Intro\n1:00 Middle\n2:00 End", duration: 600 });
  assert.equal(invalid.calls.length, 1, "a refused list falls back to the model");
  assert.deepEqual(b.chapters, [
    { seconds: 0, title: "Opening" },
    { seconds: 150, title: "The main idea" },
    { seconds: 370, title: "Closing" },
  ]);
});

test("criterion 6: a video under three minutes with no YouTube list gets no chapters and no model call", async () => {
  const llm = fakeLlm([
    { timestamp: "0:00:00", title: "A" },
    { timestamp: "0:00:40", title: "B" },
    { timestamp: "0:01:20", title: "C" },
  ]);
  for (const duration of [65, 179]) {
    const got = await findChapters({ llm: llm.llm, user: "transcript", description: "No chapters here.", duration });
    assert.equal(got.chapters, null, `${duration}s`);
  }
  assert.equal(llm.calls.length, 0);
});

test("YouTube chapters show whatever the video's length", async () => {
  const llm = fakeLlm(new Error("not to be asked"));
  const got = await findChapters({ llm: llm.llm, user: "t", description: "0:00 Hook\n0:40 Demo\n1:30 Outro", duration: 120 });
  assert.deepEqual(got.chapters, [
    { seconds: 0, title: "Hook" },
    { seconds: 40, title: "Demo" },
    { seconds: 90, title: "Outro" },
  ]);
  assert.equal(llm.calls.length, 0);
});

test("criterion 3: the model's chapters are made to follow YouTube's rules", () => {
  const duration = 1815;
  const raw = [
    { timestamp: "0:03:19", title: "Sponsor" },
    { timestamp: "0:00:04", title: "Overview" }, // not quite at the start, and out of order
    { timestamp: "0:01:08", title: "Training news" },
    { timestamp: "0:01:12", title: "Too close to the last" },
    { timestamp: "nonsense", title: "No time" },
    { timestamp: "0:30:10", title: "Starts in the last ten seconds" },
    { timestamp: "0:45:00", title: "Past the end" },
  ];
  const got = settleChapters(raw, duration);
  assert.ok(got, "three usable chapters are left");
  followsYouTubeRules(got!, duration);
  assert.deepEqual(got!.map((c) => c.title), ["Overview", "Training news", "Sponsor"]);
});

test("criterion 3: fewer than three usable chapters from the model means none", () => {
  assert.equal(settleChapters([{ timestamp: "0:00:00", title: "All of it" }, { timestamp: "0:03:00", title: "End" }], 600), null);
  assert.equal(settleChapters([], 600), null);
});

test("criterion 3: whatever the model says, what findChapters returns follows the rules", async () => {
  const duration = 413;
  const llm = fakeLlm([
    { timestamp: "0:00:00", title: "  Limitations of   physics forecasts " },
    { timestamp: "0:01:34", title: "Multi-scale meshes" },
    { timestamp: "0:03:09", title: "Training on raw sensor data" },
    { timestamp: "0:06:21", title: "Sponsor" },
  ]);
  const got = await findChapters({ llm: llm.llm, user: "transcript", description: null, duration });
  assert.ok(got.chapters);
  followsYouTubeRules(got.chapters!, duration);
  assert.equal(got.chapters![0]!.title, "Limitations of physics forecasts", "a title's stray spaces are tidied");
  assert.ok(llm.calls[0]!.startsWith("transcript"), "the model reads the analysis's own request");
});

test("criterion 11: a failed chapters call is reported to the caller, not swallowed into chapters", async () => {
  const llm = fakeLlm(new Error("model down"));
  await assert.rejects(findChapters({ llm: llm.llm, user: "t", description: null, duration: 900 }), /model down/);
});
