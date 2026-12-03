import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Timeline } from "./Timeline.js";
import type { Moment } from "../../routes/analyses.js";
import type { Chapter } from "../../../db/schema.js";
import { descriptionChapters } from "../../../analysis/chapters.js";

// Round 4 checks, from the card's acceptance criteria and the approved design:
// where a chapter sits in the keyboard order, where it sends a reader when the
// video cannot be embedded, which part of the strip belongs to the chapters and
// which to the ripples, and the edges of YouTube's rules for a maker's list.

// The UiPath video (j8t5pgqq) that the design was drawn on, with its maker's chapters.
const source = { kind: "youtube", externalId: "L7hEflQAQeg", url: "https://www.youtube.com/watch?v=L7hEflQAQeg", durationSeconds: 943 };
const moments: Moment[] = [
  { id: "m1", section: "term", name: "agentic process orchestration", seconds: 25 },
  { id: "m2", section: "term", name: "system 2 agent", seconds: 218 },
  { id: "m3", section: "tool", name: "Maestro Flow", seconds: 600 },
];
const chapters: Chapter[] = [
  { seconds: 0, title: "Introduction" },
  { seconds: 76, title: "Deterministic automation and focused decisions" },
  { seconds: 190, title: "System 1 and System 2 in Maestro Flow" },
  { seconds: 247, title: "Live account fraud investigation" },
  { seconds: 462, title: "Reranking and hill climbing" },
  { seconds: 614, title: "Tournament reranking" },
  { seconds: 714, title: "Email classification and routing" },
  { seconds: 908, title: "Try Maestro Flow" },
];
const render = async (props: Parameters<typeof Timeline>[0]) => String(await (<Timeline {...props} />).toString());

test("keyboard: the chapters come after every ripple and before the strip's end, so 'Skip the timeline' skips them too", async () => {
  const html = await render({ source, moments, chapters, playable: true });
  const at = (re: RegExp) => html.search(re);
  const skip = at(/<a class="rp-skip" href="#(rp-end-[^"]+)"/);
  const target = html.match(/<a class="rp-skip" href="#(rp-end-[^"]+)"/)![1]!;
  const lastRing = html.lastIndexOf('class="rp-ring"');
  const firstChapter = html.indexOf('class="rp-ch"');
  const lastChapter = html.lastIndexOf('class="rp-ch"');
  const end = html.indexOf(`id="${target}"`);
  assert.ok(skip >= 0 && lastRing > skip, "the skip link comes first, then the ripples");
  assert.ok(firstChapter > lastRing, "the first chapter comes after the last ripple");
  assert.ok(end > lastChapter, "the skip link's target is after the last chapter");
  // Each chapter is a link a keyboard can reach: an <a> with an href and no negative tabindex.
  const links = [...html.matchAll(/<a([^>]*)class="rp-ch"([^>]*)>/g)].map((m) => m[0]);
  assert.equal(links.length, 8);
  for (const l of links) {
    assert.match(l, /href="https:\/\/www\.youtube\.com\/watch\?v=L7hEflQAQeg&(amp;)?t=\d+s"/);
    assert.doesNotMatch(l, /tabindex="-1"/);
  }
});

test("criterion 7: where the video can't be embedded, each chapter opens YouTube in a new tab at its own second", async () => {
  const html = await render({ source, moments, chapters, playable: false });
  const links = [...html.matchAll(/<a[^>]*class="rp-ch"[^>]*>/g)].map((m) => m[0]);
  assert.equal(links.length, chapters.length);
  links.forEach((l, i) => {
    assert.ok(l.includes(`t=${chapters[i]!.seconds}s"`), `chapter ${i + 1} links to its own start`);
    assert.match(l, /target="_blank"/);
    assert.doesNotMatch(l, /data-t=/, "nothing marks it for the page's own player");
  });
  // On an embeddable video the same links carry their start for the page's player.
  const playable = await render({ source, moments, chapters, playable: true });
  const starts = [...playable.matchAll(/<a[^>]*class="rp-ch"[^>]*data-t="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(starts, chapters.map((c) => c.seconds));
});

test("criterion 8: every chapter's caption carries its whole name, however long", async () => {
  const long = "Ali Ghodsi joins the show: Databricks’ early bets on cloud, AI, and open source";
  const html = await render({ source, moments, chapters: [{ seconds: 0, title: long }, ...chapters.slice(1)], playable: true });
  assert.ok(html.includes(`<span class="rp-name">${long}</span>`));
});

// The strip's ground: the design gives everything below the waterline over a
// chapter's stretch to that chapter, and leaves the ripples as they are above it.
const css = readFileSync(fileURLToPath(new URL("../../../client/timeline.css", import.meta.url)), "utf8");
const rule = (selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`(^|\\n)${esc}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `the stylesheet has a rule for ${selector}`);
  return m![2]!;
};
const prop = (body: string, name: string) => body.match(new RegExp(`(^|[\\s;])${name}\\s*:\\s*([^;]+);`))?.[2]?.trim();

test("design: a chapter's ground starts under the waterline, and the line drawn above it lets the ripples have their side", () => {
  const ch = rule(".rp-ch");
  const top = prop(ch, "top")!;
  assert.match(top, /var\(--_rise\)/, "a chapter is placed from the waterline");
  const offset = Number(top.match(/var\(--_rise\)\s*([+-])\s*(\d+(?:\.\d+)?)px/)?.slice(1).join("") ?? "0");
  assert.ok(offset >= 0, `a chapter's clickable ground does not reach above the waterline (top: ${top})`);
  const bar = rule(".rp-ch-bar");
  assert.equal(prop(bar, "pointer-events"), "none", "the drawn segment does not take clicks meant for the ripples");
  assert.equal(prop(bar, "height"), "3px", "the cut line is 3px at rest");
  // The chapters sit over the waterline and its ruler, so a click under the line reaches them.
  const base = Number(prop(rule(".rp-base"), "z-index"));
  assert.ok(Number(prop(ch, "z-index")) > base, "chapters are layered over the waterline");
});

test("criteria 1 and 5: the edges of YouTube's rules for a maker's list", () => {
  const dur = 943;
  const ok = "0:00 Intro\n1:16 Part two\n3:10 Part three";
  assert.deepEqual(descriptionChapters(ok, dur), [
    { seconds: 0, title: "Intro" },
    { seconds: 76, title: "Part two" },
    { seconds: 190, title: "Part three" },
  ]);
  assert.equal(descriptionChapters("0:05 Intro\n1:16 Part two\n3:10 Part three", dur), null, "the first is not 0:00");
  assert.equal(descriptionChapters("0:00 Intro\n1:16 Part two", dur), null, "only two");
  assert.equal(descriptionChapters("0:00 Intro\n3:10 Part three\n1:16 Part two", dur), null, "times go down");
  assert.equal(descriptionChapters("0:00 Intro\n0:09 Too short\n3:10 Part three", dur), null, "a chapter under ten seconds");
  assert.equal(descriptionChapters("", dur), null);
  assert.equal(descriptionChapters(null, dur), null);
  // Hours, as in the Databricks video, read as seconds; the last chapter runs to the end.
  const hours = descriptionChapters("(0:00) A\n(8:50) B\n(22:04) C\n(38:25) D\n(44:02) E\n(1:00:00) F", 3726);
  assert.deepEqual(hours?.map((c) => c.seconds), [0, 530, 1324, 2305, 2642, 3600]);
});
