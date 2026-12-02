import { test } from "node:test";
import assert from "node:assert/strict";
import { BestMoments } from "./BestMoments.js";
import type { BestMoment } from "../../routes/analyses.js";

// The tl;dr box: its header, its two parts in order, and what it shows when one is missing.

const source = { kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1634 } as Parameters<typeof BestMoments>[0]["source"];
const best: BestMoment[] = [
  { position: 1, title: "Rerank search results using tournament brackets", why: "Compare documents head-to-head.", itemId: "i1", section: "argument", name: "x", seconds: 598 },
  { position: 2, title: "Bootstrap classification categories", why: "Define categories with a big model.", itemId: "i2", section: "tool", name: "y", seconds: 763 },
  { position: 3, title: "Weave AI judgment into rules", why: "Keep code as the spine.", itemId: "i3", section: "term", name: "z", seconds: 97 },
];
const LINE = "you build search or RAG and want faster, cheaper reranking.";
const render = async (props: Parameters<typeof BestMoments>[0]) => String(await (<BestMoments {...props} />).toString());

test("the box is headed tl;dr, starts open, and keeps Watch All 3 in its header", async () => {
  const html = await render({ best, watchIf: LINE, source, playable: true });
  assert.match(html, /<h2 id="best-heading">tl;dr<\/h2>/);
  assert.doesNotMatch(html, /<h2[^>]*>Best Three Moments<\/h2>/);
  assert.match(html, /<details class="block-fold" open/);
  const summary = html.slice(html.indexOf("<summary"), html.indexOf("</summary>"));
  assert.match(summary, /class="best-watch"[^]*Watch All 3/);
});

test("the line comes first, then the Best Three Moments label, then the three cards", async () => {
  const html = await render({ best, watchIf: LINE, source, playable: true });
  const at = (s: string) => html.indexOf(s);
  assert.ok(at(">Only Watch This Video If…</h3>") > 0);
  assert.ok(at(`<p class="tldr-if">${LINE}</p>`) > at(">Only Watch This Video If…</h3>"));
  assert.ok(at(">Best Three Moments</h3>") > at(`<p class="tldr-if">`));
  assert.ok(at('<ol class="best-list">') > at(">Best Three Moments</h3>"));
  assert.equal([...html.matchAll(/<li class="best-one">/g)].length, 3);
  assert.equal([...html.matchAll(/class="tldr-part/g)].length, 2);
});

test("without a line, only the moments show, with no empty part", async () => {
  const html = await render({ best, watchIf: null, source, playable: true });
  assert.doesNotMatch(html, /Only Watch This Video If/);
  assert.doesNotMatch(html, /tldr-if/);
  assert.equal([...html.matchAll(/class="tldr-part/g)].length, 1);
  assert.match(html, />Best Three Moments<\/h3>/);
});

test("without moments, only the line shows, and there is nothing to watch all of", async () => {
  const html = await render({ best: [], watchIf: LINE, source, playable: true });
  assert.match(html, />Only Watch This Video If…<\/h3>/);
  assert.doesNotMatch(html, /Best Three Moments/);
  assert.doesNotMatch(html, /best-watch|best-list/);
  assert.equal([...html.matchAll(/class="tldr-part/g)].length, 1);
});

test("the line is escaped like any other text", async () => {
  const html = await render({ best: [], watchIf: 'you use <script>alert("x")</script> & co.', source, playable: false });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
