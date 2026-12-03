import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";
import type { Chapter } from "../../../db/schema.js";

// The heading over the analysis page's timeline, checked against the card's
// acceptance criteria: it names the chapters (when the line is cut into any)
// and the insights, each word agreeing with its number, the chapter number
// styled as the insight number is, and nothing said about chapters when there
// are none.

const youtube = { kind: "youtube", externalId: "L7hEflQAQeg", url: "https://www.youtube.com/watch?v=L7hEflQAQeg", durationSeconds: 1000 };
const other = { kind: "podcast", externalId: "ep-12", url: "https://example.com/ep-12", durationSeconds: 1000 };

const momentsOf = (n: number): Moment[] =>
  Array.from({ length: n }, (_, i) => ({ id: `m${i}`, section: (["tool", "term", "argument"] as const)[i % 3]!, name: `Item ${i}`, seconds: 10 + i * 17 }));
const chaptersOf = (n: number): Chapter[] => Array.from({ length: n }, (_, i) => ({ seconds: i * Math.floor(1000 / n), title: `Part ${i + 1}` }));

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const heading = (html: string) => html.match(/<h2 class="rp-title"[^>]*>([\s\S]*?)<\/h2>/)![1]!;
// What a reader sees: the heading's words, with the markup taken out and the spaces settled.
const words = (html: string) => heading(html).replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const counts = (html: string) => [...heading(html).matchAll(/<span class="rp-count">(\d+)<\/span>/g)].map((m) => Number(m[1]));
const segments = (html: string) => (html.match(/<li class="rp-ch-item"/g) ?? []).length;
const rings = (html: string) => (html.match(/<a class="rp-ring"/g) ?? []).length;

test("criterion 1: a video with 5 chapters and 17 insights says so", async () => {
  const html = await render({ source: youtube, moments: momentsOf(17), chapters: chaptersOf(5) });
  assert.equal(words(html), "This video contains 5 chapters and 17 insights");
});

test("criterion 1: the heading is drawn in capitals by the stylesheet, as before", () => {
  const css = readFileSync(new URL("../../../client/site.css", import.meta.url), "utf8");
  const rule = css.match(/\.rp-label \{[^}]*\}/)![0];
  assert.match(rule, /text-transform: uppercase/);
});

test("criteria 2 and 3: the numbers equal the chapter segments and the rings drawn", async () => {
  for (const [c, n] of [[2, 3], [5, 17], [14, 30], [16, 53], [99, 120]] as const) {
    const html = await render({ source: youtube, moments: momentsOf(n), chapters: chaptersOf(c) });
    assert.equal(segments(html), c);
    assert.equal(rings(html), n);
    assert.deepEqual(counts(html), [c, n], `${c} chapters, ${n} insights`);
  }
});

test("criterion 4: each word agrees with its own number", async () => {
  const cases: [number, number, string][] = [
    [1, 17, "This video contains 1 chapter and 17 insights"],
    [5, 1, "This video contains 5 chapters and 1 insight"],
    [1, 1, "This video contains 1 chapter and 1 insight"],
    [2, 2, "This video contains 2 chapters and 2 insights"],
  ];
  for (const [c, n, said] of cases) {
    assert.equal(words(await render({ source: youtube, moments: momentsOf(n), chapters: chaptersOf(c) })), said);
  }
  assert.equal(words(await render({ source: youtube, moments: momentsOf(1) })), "This video contains 1 insight");
});

test("criterion 5: with no chapters the heading is as it was, with no chapters and no 0", async () => {
  for (const none of [null, undefined, [] as Chapter[]]) {
    const html = await render({ source: youtube, moments: momentsOf(2), chapters: none });
    assert.equal(words(html), "This video contains 2 insights");
    assert.doesNotMatch(heading(html), /chapter|>0</i);
    assert.equal(heading(html).trim(), 'This video contains <span class="rp-count">2</span> insights');
  }
});

test("criterion 6: the chapter number is marked up exactly as the insight number", async () => {
  const h = heading(await render({ source: youtube, moments: momentsOf(17), chapters: chaptersOf(5) }));
  const spans = [...h.matchAll(/<span class="rp-count">(\d+)<\/span>/g)];
  assert.equal(spans.length, 2);
  const css = readFileSync(new URL("../../../client/timeline.css", import.meta.url), "utf8");
  assert.match(css, /\.rp-count \{[^}]*text-decoration: underline/);
});

test("criterion 7: while analysing, nothing found reads 'Finding', then the counts as the strip fills", async () => {
  const empty = await render({ source: youtube, moments: [], chapters: chaptersOf(5), live: true, still: true, v: "1" });
  assert.equal(words(empty), "Finding this video's insights");
  const insightsOnly = await render({ source: youtube, moments: momentsOf(6), chapters: null, live: true, still: true, v: "2" });
  assert.equal(words(insightsOnly), "This video contains 6 insights");
  const both = await render({ source: youtube, moments: momentsOf(11), chapters: chaptersOf(5), live: true, still: true, v: "3" });
  assert.equal(words(both), "This video contains 5 chapters and 11 insights");
});

test("criterion 8: a source that is not a YouTube video says 'source', with the same rules", async () => {
  assert.equal(words(await render({ source: other, moments: momentsOf(17), chapters: chaptersOf(5) })), "This source contains 5 chapters and 17 insights");
  assert.equal(words(await render({ source: other, moments: momentsOf(1), chapters: chaptersOf(1) })), "This source contains 1 chapter and 1 insight");
  assert.equal(words(await render({ source: other, moments: momentsOf(3) })), "This source contains 3 insights");
  assert.equal(words(await render({ source: other, moments: [], live: true })), "Finding this source's insights");
});

test("criterion 10: nothing but the heading changes when chapters are given", async () => {
  // The strip's own label for screen readers still counts the insights only.
  const html = await render({ source: youtube, moments: momentsOf(17), chapters: chaptersOf(5) });
  assert.match(html, /role="group" aria-label="17 items across 16:40"/);
  const without = await render({ source: youtube, moments: momentsOf(17) });
  const strip = (h: string) => h.slice(h.indexOf("</h2>"));
  // Below the heading, the only difference is the chapters' own list.
  assert.equal(strip(html).replace(/<ol class="rp-chs">[\s\S]*?<\/ol>/, ""), strip(without));
});
