import { test } from "node:test";
import assert from "node:assert/strict";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";
import type { Chapter } from "../../../db/schema.js";

// The chapters on the analysis page's timeline, checked against the card's
// acceptance criteria: one link per chapter that plays from its start, every
// name in the markup in full, nothing about where a chapter came from, and a
// timeline with no chapters drawn exactly as before.

const source = { kind: "youtube", externalId: "L7hEflQAQeg", url: "https://www.youtube.com/watch?v=L7hEflQAQeg", durationSeconds: 943 };
const moments: Moment[] = [
  { id: "m1", section: "tool", name: "UiPath", seconds: 25 },
  { id: "m2", section: "term", name: "reranking", seconds: 462 },
  { id: "m3", section: "argument", name: "Discover categories with large models, then sort with fast ones.", seconds: 763 },
];
const chapters: Chapter[] = [
  { seconds: 0, title: "Introduction" },
  { seconds: 76, title: "Deterministic automation and focused decisions" },
  { seconds: 247, title: "Live account fraud investigation" },
  { seconds: 462, title: "Reranking & \"hill\" <climbing>" },
  { seconds: 908, title: "Try Maestro Flow" },
];

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

test("criteria 6 and 11: with no chapters the timeline is drawn exactly as without the feature", async () => {
  const before = await render({ source, moments });
  for (const none of [null, undefined, [] as Chapter[]]) {
    const html = await render({ source, moments, chapters: none, playable: true });
    assert.equal(html, before, `chapters: ${JSON.stringify(none)}`);
    assert.ok(!html.includes("rp-ch"), "nothing of the chapters is drawn");
  }
});

test("criterion 1: one chapter link per chapter, in order, each starting where its chapter does", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  const hrefs = all(html, /<a class="rp-ch" href="([^"]+)"/g).map(unescape);
  assert.deepEqual(
    hrefs,
    chapters.map((c) => `https://www.youtube.com/watch?v=L7hEflQAQeg&t=${c.seconds}s`),
  );
  // Each runs to the next one's start; the last to the end of the video.
  const spans = all(html, /<li class="rp-ch-item" (data-s="\d+" data-e="\d+")/g).map((s) => s.match(/\d+/g)!.map(Number));
  assert.deepEqual(spans, [[0, 76], [76, 247], [247, 462], [462, 908], [908, 943]]);
});

test("criterion 7: on a playable video each chapter carries its start for the page's player; otherwise it is only the YouTube link", async () => {
  const playable = await render({ source, moments, chapters, playable: true });
  assert.deepEqual(all(playable, /<a class="rp-ch"[^>]* data-t="(\d+)"/g).map(Number), [0, 76, 247, 462, 908]);
  const links = all(playable, /(<a class="rp-ch"[^>]*>)/g);
  assert.ok(links.every((a) => a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"')), "the fallback opens YouTube in a new tab");

  const unplayable = await render({ source, moments, chapters, playable: false });
  assert.equal(all(unplayable, /<a class="rp-ch"[^>]*( data-t=)/g).length, 0, "no player start on a video that cannot be embedded");
  assert.equal(all(unplayable, /(<a class="rp-ch" href="https:\/\/www\.youtube\.com\/watch\?v=L7hEflQAQeg&amp;t=\d+s" target="_blank")/g).length, chapters.length);
});

test("criterion 8: every chapter's whole name, number and span are in its caption and its label", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  const names = all(html, /<span class="rp-cap rp-ch-cap"[\s\S]*?<span class="rp-name">([\s\S]*?)<\/span>/g).map(unescape);
  assert.deepEqual(names, chapters.map((c) => c.title));
  const labels = all(html, /<a class="rp-ch"[^>]* aria-label="([^"]+)"/g).map(unescape);
  assert.deepEqual(labels, [
    "Chapter 1, 0:00 to 1:16: Introduction",
    "Chapter 2, 1:16 to 4:07: Deterministic automation and focused decisions",
    "Chapter 3, 4:07 to 7:42: Live account fraud investigation",
    'Chapter 4, 7:42 to 15:08: Reranking & "hill" <climbing>',
    "Chapter 5, 15:08 to 15:43: Try Maestro Flow",
  ]);
  assert.ok(!html.includes("<climbing>"), "a title is escaped, never markup");
  const tags = all(html, /<b class="rp-kind rp-ch-kind">([^<]+)<\/b>/g);
  assert.deepEqual(tags, ["Chapter 1", "Chapter 2", "Chapter 3", "Chapter 4", "Chapter 5"]);
});

test("criterion 8: the insights' rings are all still there beside the chapters", async () => {
  const without = await render({ source, moments });
  const withChapters = await render({ source, moments, chapters, playable: true });
  const rings = (h: string) => all(h, /(<a class="rp-ring" href="[^"]+" aria-label="[^"]+")/g);
  assert.deepEqual(rings(withChapters), rings(without));
});

test("criterion 9: nothing says whether a chapter is the maker's or Silly Goose's", async () => {
  const html = (await render({ source, moments, chapters, playable: true })).toLowerCase();
  for (const word of ["silly goose", "youtube's", "maker", "creator", "generated", "ai-made", "data-from", "from youtube", "our own"]) {
    assert.ok(!html.includes(word), `the markup mentions "${word}"`);
  }
});

test("criterion 10: a live timeline draws chapters as soon as it is handed them", async () => {
  const waiting = await render({ source, moments: [], live: true, still: true, v: "a" });
  assert.ok(!waiting.includes("rp-ch"));
  const ready = await render({ source, moments: [], chapters, playable: true, live: true, still: true, v: "b" });
  assert.equal(all(ready, /(<a class="rp-ch")/g).length, chapters.length);
});
