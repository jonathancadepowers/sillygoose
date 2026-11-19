import { test } from "node:test";
import assert from "node:assert/strict";
import { Timeline } from "./Timeline.js";
import { layoutTimeline, NARROW, WIDE } from "../../../shared/timeline.js";
import { TIMELINE_CASES } from "../../../shared/timeline.fixtures.js";
import type { Moment } from "../../routes/analyses.js";

// The contract between the server's markup and the browser script: what
// src/client/timeline.ts reads back out of the DOM, and what assistive
// technology is told.

const source = { kind: "youtube", externalId: "abc123DEF45", url: "https://www.youtube.com/watch?v=abc123DEF45", durationSeconds: 1634 };
const moments: Moment[] = [
  { id: "m-tool-a", section: "tool", name: "DALL-E", seconds: 54 },
  { id: "m-tool-b", section: "tool", name: "Midjourney", seconds: 54 },
  { id: "m-term", section: "term", name: "Softmax", seconds: 1332 },
  { id: "m-arg", section: "argument", name: "Sampling one token at a time should not be enough for coherent long-form writing.", seconds: 112 },
  { id: "m-tip", section: "tip", name: 'Pin <script>alert("x")</script> & co', seconds: 365 },
];

const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);

test("one link per item, in time order, carrying what the browser reads back", async () => {
  const html = await render({ source, moments });
  const times = all(html, /<li class="rp-item[^"]*" data-kind="[a-z]+" data-t="([0-9.]+)"/g).map(Number);
  assert.deepEqual(times, [54, 54, 112, 365, 1332]);
  assert.deepEqual(all(html, /<li class="rp-item[^"]*" data-kind="([a-z]+)"/g), ["tool", "tool", "argument", "tip", "term"]);
  assert.equal(all(html, /(<a class="rp-ring")/g).length, moments.length);

  // The browser rebuilds the layout from data-duration and each data-t.
  assert.match(html, /<div class="rp" role="group" aria-label="Timeline: 5 items across 27:14" data-duration="1634"/);
  const wide = layoutTimeline(moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds })), 1634, WIDE);
  const narrow = layoutTimeline(moments.map((m) => ({ id: m.id, section: m.section, name: m.name, t: m.seconds })), 1634, NARROW);
  assert.ok(html.includes(`--rise:${wide.rise}px`) && html.includes(`--rise-n:${narrow.rise}px`), "both layouts are written into the root");
  for (const name of ["--sw", "--u", "--a0", "--a1", "--a0-n", "--a1-n"]) assert.ok(html.includes(`${name}:`), `${name} is set on the root`);
  for (const name of ["--x", "--r", "--z", "--d", "--xn", "--rn", "--zn", "--dn"]) {
    assert.equal(all(html, new RegExp(`(${name}:)`, "g")).length >= moments.length, true, `${name} is set on every item`);
  }
});

test("each ring links to its own moment and names itself usefully", async () => {
  const html = await render({ source, moments });
  const hrefs = all(html, /<a class="rp-ring" href="([^"]+)"/g);
  assert.deepEqual(hrefs.map((h) => h.replace(/&amp;/g, "&")), [54, 54, 112, 365, 1332].map((t) => `https://www.youtube.com/watch?v=abc123DEF45&t=${t}s`));
  const labels = all(html, /aria-label="([^"]+)" aria-describedby=/g);
  assert.equal(labels[0], "Tool at 0:54: DALL-E");
  assert.equal(labels[2], "Argument at 1:52: Sampling one token at a time should not be enough for coherent long-form writing.");
  assert.ok(labels.every((l) => !/\. at \d/.test(l)), "no sentence's full stop is left stranded before the time");

  // Links open a new tab, and say so once through a shared hidden description.
  assert.equal(all(html, /(target="_blank" rel="noopener noreferrer")/g).length, moments.length);
  const noteIds = new Set(all(html, /aria-describedby="([^"]+)"/g));
  assert.equal(noteIds.size, 1);
  const noteId = [...noteIds][0]!;
  assert.equal(all(html, new RegExp(`(id="${noteId}")`, "g")).length, 1, "the description exists exactly once");
  assert.match(html, new RegExp(`id="${noteId}">Opens the video at this moment in a new tab\\.`));
});

test("there is a way past the rings for keyboard users", async () => {
  const html = await render({ source, moments });
  const skip = /<a class="rp-skip" href="#([^"]+)">Skip the timeline<\/a>/.exec(html);
  assert.ok(skip, "a skip link comes first");
  assert.ok(html.indexOf('class="rp-skip"') < html.indexOf('class="rp-ring"'), "it precedes every ring");
  assert.match(html, new RegExp(`<span class="rp-end" id="${skip![1]}" tabindex="-1"></span>`));
  assert.ok(html.indexOf(`id="${skip![1]}"`) > html.lastIndexOf('class="rp-ring"'), "its target follows every ring");
});

test("names are escaped, never injected", async () => {
  const html = await render({ source, moments });
  assert.ok(!html.includes("<script>alert"), "markup in a name is not emitted as markup");
  assert.ok(html.includes("&lt;script&gt;"), "it is shown as text");
});

test("nothing is drawn when there is nothing to show", async () => {
  assert.equal(await render({ source, moments: [] }), "");
});

test("two timelines on one page do not share ids", async () => {
  const [a, b] = TIMELINE_CASES();
  const one = await render({ source, moments: a!.items.map((i) => ({ id: i.id, section: "tool", name: i.name, seconds: i.t })) });
  const two = await render({ source, moments: b!.items.map((i) => ({ id: i.id, section: "tool", name: i.name, seconds: i.t })) });
  const ids = (h: string) => all(h, / id="([^"]+)"/g);
  assert.equal(ids(one).filter((id) => ids(two).includes(id)).length, 0);
});

test("a folded nest shows its count", async () => {
  const pile = TIMELINE_CASES().find((c) => c.key === "pile")!;
  const html = await render({ source: { ...source, durationSeconds: pile.durationSeconds }, moments: pile.items.map((i) => ({ id: i.id, section: "tool", name: i.name, seconds: i.t })) });
  assert.match(html, /<b class="rp-more" style="--x:[0-9.]+">\+\d+<\/b>/);
  assert.ok(all(html, /(class="rp-item rp-tool rp-fold)/g).length > 0, "folded items are marked");
});
