import { test } from "node:test";
import assert from "node:assert/strict";
import type { WindowData, WindowItem, WindowVideo } from "./gather.js";
import type { Written } from "./write.js";

// The job that writes an issue of Field Notes (src/worker/edition-write.ts), from the card's
// acceptance criteria: the draft is for exactly the window given; the model named writes it, and the
// method notes name it; every video, link, moment and channel count it cites is checked against the
// data, a failing draft goes back once, and one that still fails gives nothing to save; the
// unanalysed videos of the window are listed under "could not be included"; the editor's reviews
// and notes on earlier issues go to the writer.

// The modules reach the database's when they are imported; nothing here touches a database.
process.env.DATABASE_URL ??= "postgres://localhost/unused";
process.env.GEMINI_API_KEY ??= "unused";
const { prepare, assemble, readAnswer, dataText, longDay } = await import("./write.js");
const { writeIssue, systemPrompt } = await import("./job.js");
const { dayOf } = await import("./gather.js");
const { Edition } = await import("../web/editions.js");

const item = (id: string, section: string, name: string, extra: Partial<WindowItem> = {}): WindowItem => ({ id, section, name, said: name, thing: null, role: null, kind: null, lab: null, tag: null, what: `What ${name} is.`, context: null, seconds: 60, link: null, hidden: false, ...extra });
const video = (publicId: string, channel: string, items: WindowItem[], at = "2026-11-21T10:00:00Z"): WindowVideo => ({ publicId, youtubeId: `yt-${publicId}`, title: `A video by ${channel}`, channel, beat: "news", publishedAt: at, durationSeconds: 1800, summary: "A summary.", pipelineVersion: "v1", costUsd: 0, items });
const data: WindowData = {
  window: { from: "2026-11-20", to: "2026-12-03" },
  made: "2026-12-04T00:00:00Z",
  channels: [
    { id: "c1", name: "Matt Wolfe", beat: "news", followedFrom: "2026-11-15T00:00:00Z", lastError: null, videos: 2 },
    { id: "c2", name: "Theo", beat: "builders", followedFrom: "2026-11-15T00:00:00Z", lastError: null, videos: 1 },
    { id: "c3", name: "AI Jason", beat: "builders", followedFrom: "2026-11-15T00:00:00Z", lastError: null, videos: 0 },
  ],
  videos: [
    video("aaaa1111", "Matt Wolfe", [item("11111111-0000-4000-8000-000000000001", "tool", "Herdr", { thing: "e-herdr", kind: "product", link: "https://herdr.dev", seconds: 42, role: "mention", context: "Said in passing." }), item("11111111-0000-4000-8000-000000000002", "argument", "Plan first", { seconds: 300, context: "Wolfe plans with Fable." })]),
    video("bbbb2222", "Matt Wolfe", [item("22222222-0000-4000-8000-000000000001", "term", "one-shot", { thing: "e-oneshot", seconds: 12 })]),
    video("cccc3333", "Theo", [item("33333333-0000-4000-8000-000000000001", "tool", "Claude Fable 5.2", { thing: "e-fable", kind: "model", seconds: 99 }), item("33333333-0000-4000-8000-000000000002", "term", "one-shot", { thing: "e-oneshot", seconds: 5 })]),
  ],
  missing: [{ youtubeId: "yt-miss", title: "A video that failed", channel: "Theo", publishedAt: "2026-11-25T00:00:00Z", why: "No transcript was available." }],
};
const model = { id: "claude-opus-5-5", name: "Claude Opus 5.5" };

// A draft that passes every check.
const good = (): Written => ({
  headline: "The agents went to work",
  byline: "AI aggregating AI.",
  lede: "Two arguments: [planning first](v:aaaa1111#item-2) and [one-shot builds](v:cccc3333).",
  threads: [
    {
      id: "plans",
      title: "Plan First",
      standfirst: "Everyone planned.",
      videos: ["aaaa1111", "bbbb2222", "cccc3333"],
      body: ["Matt Wolfe [said so](v:aaaa1111#item-2), and **Theo** [agreed](v:cccc3333#item-1). See [Herdr](https://herdr.dev)."],
      things: ["T1", "T2"],
      voices: [{ claim: "Plan with one model, build with another", from: "aaaa1111#2" }],
    },
  ],
  tools: [{ name: "Herdr", what: "A terminal for agents.", from: "aaaa1111#1" }],
  tips: [{ tip: "Plan first", why: "Matt Wolfe says so.", from: "aaaa1111#2" }],
  opinion: { title: "A take", body: ["Mine."] },
  radar: [{ title: "Small thing", note: "A note.", video: "bbbb2222" }],
  method: ["This issue covers 3 videos from 2 channels, published from November 20 to December 3. Claude Opus 5.5 wrote it. AI Jason published nothing."],
});
const p = prepare(data);

test("the data is numbered for the model: each row by its number in its video, each tool and term by a code, the most channels first", () => {
  assert.equal(p.items.get("aaaa1111#2")?.item.name, "Plan first");
  assert.equal(p.items.get("cccc3333#1")?.item.name, "Claude Fable 5.2");
  assert.deepEqual(
    [...p.things.values()].map((t) => [t.code, t.name, t.kind, t.channels, t.videos]),
    [
      ["T1", "one-shot", "term", 2, 2],
      ["T2", "Herdr", "tool", 1, 1],
      ["T3", "Claude Fable 5.2", "model", 1, 1],
    ],
  );
  const text = dataText(p, model);
  assert.match(text, /"v":"aaaa1111"/);
  assert.match(text, /"thing":"T2"/);
  assert.match(text, /"written": "November 20 to December 3"/);
  assert.match(text, /"name": "Claude Opus 5.5"/);
  assert.match(text, /A video that failed/, "what could not be included is in the facts for the method notes");
  assert.match(text, /Wolfe plans with Fable\./, "a point made keeps its context");
  assert.ok(!text.includes("Said in passing."), "a passing mention does not, so that a full fortnight fits");
});

test("a draft that checks out becomes an issue for exactly the window given, with the counts, moments and links looked up, not written", () => {
  const { edition, problems } = assemble(good(), p, model);
  assert.deepEqual(problems, []);
  assert.ok(edition);
  assert.deepEqual(edition.window, { from: "2026-11-20", to: "2026-12-03" });
  const t = edition.threads[0]!;
  assert.equal(t.channels, 2, "a topic's channel count is the number of different channels among its videos");
  assert.deepEqual(t.things, [
    { name: "one-shot", kind: "term", channels: 2, link: null },
    { name: "Herdr", kind: "tool", channels: 1, link: "https://herdr.dev" },
  ]);
  assert.deepEqual(t.voices[0], { claim: "Plan with one model, build with another", channel: "Matt Wolfe", publicId: "aaaa1111", youtubeId: "yt-aaaa1111", seconds: 300 });
  assert.match(t.body[0]!, /\(v:aaaa1111#item-11111111-0000-4000-8000-000000000002\)/, "a row by number becomes the row's own id, which the page opens on");
  assert.match(t.body[0]!, /\(v:cccc3333#item-33333333-0000-4000-8000-000000000001\)/);
  assert.deepEqual(edition.tools[0], { name: "Herdr", what: "A terminal for agents.", link: "https://herdr.dev", channel: "Matt Wolfe", publicId: "aaaa1111", seconds: 42, item: "11111111-0000-4000-8000-000000000001" });
  assert.deepEqual(edition.tips[0], { tip: "Plan first", why: "Matt Wolfe says so.", link: null, channel: "Matt Wolfe", publicId: "aaaa1111", youtubeId: "yt-aaaa1111", seconds: 300, item: "11111111-0000-4000-8000-000000000002" });
  assert.deepEqual(
    edition.corpus.map((v) => v.publicId),
    ["aaaa1111", "bbbb2222", "cccc3333"],
  );
  assert.deepEqual(edition.channels, [
    { name: "Matt Wolfe", beat: "news", videos: 2 },
    { name: "Theo", beat: "builders", videos: 1 },
    { name: "AI Jason", beat: "builders", videos: 0 },
  ]);
  assert.deepEqual(edition.missing, [{ title: "A video that failed", channel: "Theo", why: "No transcript was available." }], "an unanalysed video of the window is under could not be included");
  assert.ok(Edition.safeParse({ ...edition, slug: "2026-12-04", status: "draft", number: 0 }).success, "it is an edition as the page reads one");
});

test("every video, row, link and fact the draft cites is checked, and each failure says what is wrong", () => {
  const cases: [string, (w: Written) => void, RegExp][] = [
    ["a video outside the window", (w) => w.threads[0]!.videos.push("zzzz9999"), /"zzzz9999" in "videos" is not a video in this window/],
    ["a link to a video outside the window", (w) => (w.lede = "See [this](v:zzzz9999)."), /lede: the link .* is to a video that is not in this window's data/],
    ["a link to a row that is not there", (w) => (w.lede = "See [this](v:aaaa1111#item-9)."), /lede: the link .* is to row 9 of aaaa1111, which has no such row/],
    ["an outside address not in the data", (w) => (w.threads[0]!.body[0] = "See [this](https://example.com)."), /is not an address found in the data/],
    ["a link the page cannot follow", (w) => (w.lede = "See [this](/a/aaaa1111)."), /is not a link this page can follow/],
    ["broken markup", (w) => (w.lede = "See **this."), /some markup is broken/],
    ["a moment that is not a row", (w) => (w.threads[0]!.voices[0]!.from = "aaaa1111#7"), /voices\[0\]: "aaaa1111#7" is not a row/],
    ["a line under What was said from outside the topic", (w) => ((w.threads[0]!.videos = ["aaaa1111"]), (w.threads[0]!.voices[0]!.from = "cccc3333#1")), /is from a video that is not in this thread's "videos"/],
    ["a tool that is not a tool row", (w) => (w.tools[0]!.from = "aaaa1111#2"), /tools\[0\]: aaaa1111#2 is a argument row, not a tool/],
    ["an unknown tool or term", (w) => w.threads[0]!.things.push("T99"), /"T99" in "things" is not a tool or term code/],
    ["a radar item on a video outside the window", (w) => (w.radar[0]!.video = "zzzz9999"), /radar\[0\]: "zzzz9999" is not a video in this window/],
    ["two topics with one id", (w) => w.threads.push({ ...w.threads[0]! }), /the id "plans" is used by another thread/],
    ["a topic id another part of the page uses", (w) => (w.threads[0]!.id = "tools"), /"tools" is taken by another part of the page/],
    ["method notes without the video count", (w) => (w.method = ["From November 20 to December 3, 2 channels. Claude Opus 5.5 wrote it."]), /must state the number of videos, as "3 videos"/],
    ["method notes without the channel count", (w) => (w.method = ["3 videos, November 20 to December 3. Claude Opus 5.5 wrote it."]), /the number of channels with a video in the window, as "2 channels"/],
    ["method notes without the window's dates", (w) => (w.method = ["3 videos from 2 channels. Claude Opus 5.5 wrote it."]), /the first day of the window, written "November 20"/],
    ["method notes without the model's name", (w) => (w.method = ["3 videos from 2 channels, November 20 to December 3. Claude Fable 5.2 wrote it."]), /the name of the model that wrote this issue, "Claude Opus 5.5"/],
  ];
  for (const [what, spoil, says] of cases) {
    const w = good();
    spoil(w);
    const { edition, problems } = assemble(w, p, model);
    assert.equal(edition, null, `${what}: nothing to save`);
    assert.ok(problems.some((x) => says.test(x)), `${what}: ${problems.join(" | ")}`);
  }
});

test("the model's answer is read as one JSON object, fenced or not; anything else is a problem to put right", () => {
  assert.ok("written" in readAnswer("```json\n" + JSON.stringify(good()) + "\n```"));
  assert.deepEqual(readAnswer("I could not do it."), { problems: ["The answer was not one JSON object."] });
  const missing = readAnswer(JSON.stringify({ ...good(), threads: [] }));
  assert.ok("problems" in missing && missing.problems.some((x) => x.startsWith("threads")));
});

test("the window's days must be real days written as 2026-11-20", () => {
  assert.equal(dayOf("2026-11-20"), "2026-11-20");
  for (const bad of [undefined, "", "2026-11-31", "2026/11/20", "20-11-2026", "2026-11-2", "tomorrow"]) assert.equal(dayOf(bad), null, String(bad));
  assert.equal(longDay("2026-12-03"), "December 3");
});

const answer = (w: unknown, stop = "end_turn") => ({ text: JSON.stringify(w), usage: { input_tokens: 1_000_000, output_tokens: 100_000 }, stop });

test("the model named writes it: its name is in what it is told, and its price gives the cost", async () => {
  const seen: string[] = [];
  const out = await writeIssue({ data, model, example: null, earlier: [], ask: async (req) => (seen.push(req.system), answer(good())) });
  assert.ok(out.ok);
  assert.match(seen[0]!, /You are Claude Opus 5\.5/);
  assert.match(seen[0]!, /that Claude Opus 5\.5 wrote this issue, named exactly so/);
  assert.equal(out.costUsd, 4 + 2, "a million tokens in at $4 and a hundred thousand out at $20");
  assert.equal(out.rounds, 1);
});

test("a failing draft goes back to the model once, with what failed; put right, it is kept", async () => {
  const asked: { messages: { role: string; content: string }[] }[] = [];
  const bad = good();
  bad.threads[0]!.videos.push("zzzz9999");
  const out = await writeIssue({ data, model, example: null, earlier: [], ask: async (req) => (asked.push({ messages: [...req.messages] }), answer(asked.length === 1 ? bad : good())) });
  assert.ok(out.ok);
  assert.equal(out.rounds, 2);
  const back = asked[1]!.messages;
  assert.equal(back.length, 3, "the data, the first draft, and what to put right");
  assert.equal(back[1]!.role, "assistant");
  assert.match(back[2]!.content, /"zzzz9999" in "videos" is not a video in this window/);
});

test("a draft that still fails, or writing that fails, leaves nothing to save and says why", async () => {
  const bad = good();
  bad.method = ["Nothing about it."];
  const twice = await writeIssue({ data, model, example: null, earlier: [], ask: async () => answer(bad) });
  assert.equal(twice.ok, false);
  assert.ok(!twice.ok && /still failed .* after it was sent back once/.test(twice.why) && twice.problems.length > 0);
  assert.ok(!("edition" in twice));
  const refused = await writeIssue({ data, model, example: null, earlier: [], ask: async () => answer({}, "refusal") });
  assert.ok(!refused.ok && refused.why === "Claude Opus 5.5 declined to write the issue.");
  const cut = await writeIssue({ data, model, example: null, earlier: [], ask: async () => answer({}, "max_tokens") });
  assert.ok(!cut.ok && /ran out of room/.test(cut.why));
  await assert.rejects(writeIssue({ data, model, example: null, earlier: [], ask: async () => Promise.reject(new Error("overloaded")) }), /overloaded/);
});

test("the writer is given the editor's reviews of earlier issues, the replies, and the notes argued on them, and the latest issue as the example", () => {
  const issue = {
    slug: "2026-11-20",
    number: 1,
    status: "published" as const,
    headline: "The hard part moved",
    byline: null,
    lede: "Three arguments ran through these two weeks.",
    window: { from: "2026-11-06", to: "2026-11-19" },
    threads: [],
    tools: [],
    tips: [],
    opinion: null,
    radar: [],
    corpus: [],
    channels: [],
    missing: [],
    method: ["How it was made."],
    notes: [{ id: "stake", where: "lede", quote: "Three arguments", turns: [{ who: "editor" as const, text: "Only two were arguments." }, { who: "ai" as const, text: "Fair: the third was a trend." }] }],
  };
  const review = { answers: [{ q: "What should the next issue do differently?", text: "Fewer topics, more depth." }], fixes: [], reply: "Next time: four topics at most.", model: null, costUsd: null, state: null, at: new Date() };
  const text = systemPrompt(model, issue, [{ edition: issue, review }], { from: "2026-11-20", to: "2026-12-03", videos: 3, channels: 2 });
  for (const said of ["Fewer topics, more depth.", "Next time: four topics at most.", "Only two were arguments.", "Fair: the third was a trend.", "Three arguments ran through these two weeks.", "November 20", "December 3"]) assert.ok(text.includes(said), said);
});
