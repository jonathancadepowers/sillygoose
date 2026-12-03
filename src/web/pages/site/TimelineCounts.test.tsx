import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";
import type { Chapter } from "../../../db/schema.js";

// The heading over the timeline counts both things the strip draws: the
// chapters the waterline is cut into, and the insights rising from it.
// Checked against the card's acceptance criteria and the design's table of
// what each action does (the heading is text to read, not something to act on).

const source = { kind: "youtube", externalId: "96syrhwjAAA", url: "https://www.youtube.com/watch?v=96syrhwjAAA", durationSeconds: 1800 };
const momentsOf = (count: number): Moment[] =>
  Array.from({ length: count }, (_, i) => ({ id: `m${i}`, section: (["tool", "term", "argument"] as const)[i % 3]!, name: `Item ${i}`, seconds: 20 + i * 50 }));
const chaptersOf = (count: number): Chapter[] => Array.from({ length: count }, (_, i) => ({ seconds: i * 120, title: `Part ${i + 1}` }));

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const heading = (html: string) => /<h2 class="rp-title"[^>]*>([\s\S]*?)<\/h2>/.exec(html)![1]!;
const words = (h: string) => h.replace(/<[^>]+>/g, "");
const count = (html: string, re: RegExp) => [...html.matchAll(re)].length;

test("criterion 1: a video with chapters and insights names both, chapters first", async () => {
  const html = await render({ source, moments: momentsOf(17), chapters: chaptersOf(5) });
  assert.equal(
    heading(html),
    'This video contains <span class="rp-part"><span class="rp-count">5</span> chapters</span> <span class="rp-part">and <span class="rp-count">17</span> insights</span>',
  );
  assert.equal(words(heading(html)), "This video contains 5 chapters and 17 insights");
});

test("criteria 2 and 3: each number is what the strip draws", async () => {
  for (const [c, n] of [[1, 1], [3, 8], [5, 17], [14, 30]] as const) {
    const html = await render({ source, moments: momentsOf(n), chapters: chaptersOf(c) });
    const nums = [...heading(html).matchAll(/<span class="rp-count">(\d+)<\/span>/g)].map((m) => Number(m[1]));
    assert.deepEqual(nums, [count(html, /<li class="rp-ch-item"/g), count(html, /<a class="rp-ring"/g)], `${c} chapters, ${n} insights`);
  }
});

test("criterion 4: each word follows its own number", async () => {
  const wording = async (c: number, n: number) => words(heading(await render({ source, moments: momentsOf(n), chapters: chaptersOf(c) })));
  assert.equal(await wording(1, 1), "This video contains 1 chapter and 1 insight");
  assert.equal(await wording(1, 6), "This video contains 1 chapter and 6 insights");
  assert.equal(await wording(5, 1), "This video contains 5 chapters and 1 insight");
  assert.equal(await wording(14, 30), "This video contains 14 chapters and 30 insights");
});

test("criterion 5: a video with no chapters keeps today's heading, never '0 chapters'", async () => {
  for (const none of [null, undefined, [] as Chapter[]]) {
    const html = await render({ source, moments: momentsOf(2), chapters: none });
    assert.equal(heading(html), 'This video contains <span class="rp-count">2</span> insights', `chapters: ${JSON.stringify(none)}`);
    assert.ok(!/chapter|rp-part|\band\b/i.test(heading(html)));
  }
  const one = await render({ source, moments: momentsOf(1), chapters: [] });
  assert.equal(heading(one), 'This video contains <span class="rp-count">1</span> insight');
});

test("criterion 6: the chapter number is styled as the insight number is", async () => {
  const h = heading(await render({ source, moments: momentsOf(17), chapters: chaptersOf(5) }));
  assert.equal(count(h, /<span class="rp-count">\d+<\/span>/g), 2, "both numbers carry the count's own style");
  assert.equal(count(h, /class="/g), 4, "and nothing else in the heading is styled apart (two parts, two counts)");
  const css = readFileSync(new URL("../../../client/timeline.css", import.meta.url), "utf8");
  assert.match(css, /\.rp-count \{ text-decoration: underline; text-decoration-thickness: 1\.5px; text-underline-offset: 3px; \}/);
  // A number never parts from its word, and "and" never ends a line.
  assert.match(css, /\.rp-part \{ white-space: nowrap; \}/);
  assert.ok(!/\.rp-part[^{]*\{[^}]*text-decoration/.test(css), "the parts themselves are not underlined");
});

test("criterion 7: while analysing, the heading follows what is on the strip", async () => {
  // Nothing found yet, even with the chapters already on the line.
  for (const chapters of [null, chaptersOf(5)]) {
    const html = await render({ source, moments: [], chapters, live: true, still: true, v: "a" });
    assert.equal(heading(html), "Finding this video&#39;s insights");
  }
  // Insights, no chapters yet.
  assert.equal(words(heading(await render({ source, moments: momentsOf(6), chapters: null, live: true, still: true, v: "b" }))), "This video contains 6 insights");
  // Both on the strip: the copy the page swaps in carries both counts.
  assert.equal(words(heading(await render({ source, moments: momentsOf(11), chapters: chaptersOf(5), live: true, still: true, v: "c" }))), "This video contains 5 chapters and 11 insights");
});

test("criterion 8: a source that is not a video is called a source, with the same rules", async () => {
  const other = { ...source, kind: "podcast" };
  assert.equal(words(heading(await render({ source: other, moments: momentsOf(17), chapters: chaptersOf(5) }))), "This source contains 5 chapters and 17 insights");
  assert.equal(words(heading(await render({ source: other, moments: momentsOf(1), chapters: chaptersOf(1) }))), "This source contains 1 chapter and 1 insight");
  assert.equal(words(heading(await render({ source: other, moments: momentsOf(17), chapters: null }))), "This source contains 17 insights");
  assert.equal(heading(await render({ source: other, moments: [], live: true, v: "a" })), "Finding this source&#39;s insights");
});

test("the heading is text to read: no links, no tab stops, nothing that reacts to a pointer", async () => {
  const h = heading(await render({ source, moments: momentsOf(17), chapters: chaptersOf(5) }));
  assert.ok(!/<(a|button)\b|href=|tabindex=|role=|title=|onclick/i.test(h), h);
  const css = readFileSync(new URL("../../../client/timeline.css", import.meta.url), "utf8");
  for (const cls of ["rp-title", "rp-count", "rp-part", "rp-label"]) {
    for (const rule of css.matchAll(new RegExp(`([^{}]*\\.${cls}\\b[^{}]*)\\{([^}]*)\\}`, "g"))) {
      assert.ok(!/cursor\s*:/.test(rule[2]!), `${rule[1]!.trim()} sets no cursor`);
      assert.ok(!/:hover|:active/.test(rule[1]!), `${rule[1]!.trim()} has no hover or press state`);
      assert.ok(!/user-select|pointer-events/.test(rule[2]!), `${rule[1]!.trim()} leaves the text selectable`);
    }
  }
  // Tab goes first to "Skip the timeline", which on a narrow window still hides the whole heading (its room kept).
  const html = await render({ source, moments: momentsOf(17), chapters: chaptersOf(5) });
  assert.ok(html.indexOf('class="rp-skip"') < html.indexOf('class="rp-ring"'));
  assert.match(css, /@media \(max-width: 520px\) \{\s*\.rp-panel:has\(\.rp-skip:focus-visible\) \.rp-title \{ visibility: hidden; \}/);
});

test("criterion 10: the strip's own label for screen readers is unchanged", async () => {
  const html = await render({ source, moments: momentsOf(17), chapters: chaptersOf(5) });
  assert.match(html, /role="group" aria-label="17 items across 30:00"/);
});
