import { test } from "node:test";
import assert from "node:assert/strict";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";
import type { Chapter } from "../../../db/schema.js";

// Where the chapters sit on the timeline, from the card's acceptance criteria
// and the approved design: the cut waterline covers the whole video with no
// overlap and no hole, each caption reads tag, time range, play mark, name in
// that order, and a live strip with no chapters is drawn exactly as before.

const source = { kind: "youtube", externalId: "jzja7354xyz", url: "https://www.youtube.com/watch?v=jzja7354xyz", durationSeconds: 3726 };
const moments: Moment[] = [
  { id: "a", section: "tool", name: "Databricks", seconds: 40 },
  { id: "b", section: "term", name: "AGI", seconds: 1400 },
  { id: "c", section: "argument", name: "Stay private as long as you can.", seconds: 2400 },
];
// The Databricks CEO video's own chapters (criterion 2).
const chapters: Chapter[] = [
  { seconds: 0, title: "Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source" },
  { seconds: 530, title: "Is AGI Already Here? Why Enterprise AI Is Falling Behind" },
  { seconds: 1324, title: "Live Demo: How Databricks Uses Agentic AI For Efficiency" },
  { seconds: 2305, title: "Databricks IPO: The Case for Staying Private" },
  { seconds: 2642, title: "RSI, Cyber Risk & the Doom Debate" },
];

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const vars = (html: string) =>
  [...html.matchAll(/<li class="rp-ch-item"[^>]* style="--s:([\d.]+);--e:([\d.]+);--m:([\d.]+)"/g)].map((m) => m.slice(1, 4).map(Number) as [number, number, number]);

test("criteria 2 and 3: the cut waterline runs from 0:00 to the end, each segment starting where the one before ends", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  const v = vars(html);
  assert.equal(v.length, 5);
  assert.equal(v[0]![0], 0, "the first chapter starts at 0:00");
  assert.equal(v.at(-1)![1], 1, "the last chapter runs to the end of the video");
  for (let i = 1; i < v.length; i++) assert.equal(v[i]![0], v[i - 1]![1], `chapter ${i + 1} starts where chapter ${i} ends`);
  for (const [s, e, m] of v) {
    assert.ok(s < e, "every chapter has some length");
    assert.ok(Math.abs(m - (s + e) / 2) < 1e-6, "the caption is centred on its chapter");
  }
  // The starts, as fractions of the video, are the five the criterion names.
  assert.deepEqual(
    v.map(([s]) => Math.round(s * 3726)),
    [0, 530, 1324, 2305, 2642],
  );
});

test("design: a chapter's caption reads its tag, its time range, the play mark, then its name", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  const caps = [...html.matchAll(/<span class="rp-cap rp-ch-cap" aria-hidden="true"><span class="rp-cap-in">([\s\S]*?)<\/span><\/span>/g)].map((m) => m[1]!);
  assert.equal(caps.length, 5);
  caps.forEach((cap, i) => {
    const order = ["rp-ch-kind", "rp-time", "rp-ch-play", "rp-name"].map((cls) => cap.indexOf(cls));
    assert.ok(order.every((at) => at >= 0), `caption ${i + 1} has all four parts`);
    assert.deepEqual([...order].sort((a, b) => a - b), order, `caption ${i + 1} is in the design's order`);
  });
  assert.match(caps[3]!, /Chapter 4<\/b><span class="rp-time">38:25–44:02<\/span>/);
  assert.match(caps[4]!, /Chapter 5<\/b><span class="rp-time">44:02–1:02:06<\/span>/);
});

test("criteria 6 and 11: a live strip without chapters is drawn exactly as one never given any", async () => {
  const before = await render({ source, moments, live: true, still: true, v: "x" });
  for (const none of [null, undefined, [] as Chapter[]]) {
    assert.equal(await render({ source, moments, chapters: none, playable: true, live: true, still: true, v: "x" }), before);
  }
});

test("criterion 3: a shorter video's chapters stay inside its axis and the last runs to its end", async () => {
  const short = { ...source, durationSeconds: 600 };
  const html = await render({ source: short, moments, chapters: [{ seconds: 0, title: "A" }, { seconds: 200, title: "B" }, { seconds: 400, title: "C" }], playable: true });
  const v = vars(html);
  assert.ok(v.every(([s, e]) => s >= 0 && e <= 1), "every segment is inside the axis");
  assert.equal(v.at(-1)![1], 1);
});
