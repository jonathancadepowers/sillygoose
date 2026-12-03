import { test } from "node:test";
import assert from "node:assert/strict";
import { clearOutVerdict, MIN_VIDEO_SECONDS, newVideoVerdict, parseLength, tooShort } from "./length.js";

// A video published a moment ago: one whose length is not known still waits for the next look.
const fresh = new Date();

// The two-minute rule: a video the site finds itself is passed over when it is shorter than two
// minutes, its length learned from YouTube before anything is spent on it; and the one-time
// clear-out of the short videos already here.

const page = (id: string, seconds: string, extra = "") =>
  `<html>${extra}<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"${id}","title":"A {braced} title","lengthSeconds":"${seconds}","keywords":["a"]}};</script></html>`;

test("the length is read from the player's details for this video", () => {
  assert.equal(parseLength(page("abc123DEF45", "213"), "abc123DEF45"), 213);
  assert.equal(parseLength(page("abc123DEF45", "119"), "abc123DEF45"), 119);
});

test("another video's length on the page is not taken for this one's", () => {
  // A suggested video's details come first on the page; this video's are later.
  const html = `{"lengthSeconds":"45"}` + page("abc123DEF45", "900");
  assert.equal(parseLength(html, "abc123DEF45"), 900);
});

test("without the player's details, the page's own duration stands in", () => {
  assert.equal(parseLength(`<meta itemprop="duration" content="PT1M59S">`, "abc123DEF45"), 119);
  assert.equal(parseLength(`<meta itemprop="duration" content="PT2M0S">`, "abc123DEF45"), 120);
  assert.equal(parseLength(`<meta itemprop="duration" content="PT1H2M3S">`, "abc123DEF45"), 3723);
});

test("a page that does not say, or a live stream still going (0), gives no length", () => {
  assert.equal(parseLength("<html>nothing here</html>", "abc123DEF45"), null);
  assert.equal(parseLength(page("abc123DEF45", "0"), "abc123DEF45"), null);
  assert.equal(parseLength(`<meta itemprop="duration" content="PT0S">`, "abc123DEF45"), null);
});

test("under two minutes is 1:59 and less; exactly 2:00 is long enough", () => {
  assert.equal(MIN_VIDEO_SECONDS, 120);
  assert.equal(tooShort(119), true);
  assert.equal(tooShort(45), true);
  assert.equal(tooShort(120), false);
  assert.equal(tooShort(3600), false);
  // Not known is not short.
  assert.equal(tooShort(null), false);
  assert.equal(tooShort(undefined), false);
  assert.equal(tooShort(0), false);
});

test("a new video found by a look: a Short, unsure, too short, length not known, or taken", () => {
  assert.equal(newVideoVerdict(true, null, fresh), "short");
  assert.equal(newVideoVerdict(null, null, fresh), "unsure");
  // YouTube would not say how long it is: left for the next look, not counted as skipped.
  assert.equal(newVideoVerdict(false, null, fresh), "unknown");
  assert.equal(newVideoVerdict(false, 0, fresh), "unknown");
  assert.equal(newVideoVerdict(false, 45, fresh), "brief");
  assert.equal(newVideoVerdict(false, 119, fresh), "brief");
  assert.equal(newVideoVerdict(false, 120, fresh), "take");
  assert.equal(newVideoVerdict(false, 1634, fresh), "take");
});

const row = { publicId: "k3f9x2qm", seconds: 90, byPerson: false, firstAnalysed: new Date("2026-11-25T10:00:00Z") };
const none = new Set<string>();

test("the clear-out removes a short video the site found itself, even one a visitor later opened", () => {
  assert.equal(clearOutVerdict(row, none), "remove");
  assert.equal(clearOutVerdict({ ...row, seconds: 119 }, none), "remove");
});

test("the clear-out keeps two minutes and longer, and anything whose length is not known", () => {
  assert.equal(clearOutVerdict({ ...row, seconds: 120 }, none), "long enough");
  assert.equal(clearOutVerdict({ ...row, seconds: null }, none), "length not known");
  assert.equal(clearOutVerdict({ ...row, seconds: 0 }, none), "length not known");
});

test("the clear-out keeps a short video a person added", () => {
  // Some run of it was asked for by a visitor.
  assert.equal(clearOutVerdict({ ...row, byPerson: true }, none), "by a person");
  // First analysed before the site began following channels on 22 Nov 2026.
  assert.equal(clearOutVerdict({ ...row, firstAnalysed: new Date("2026-11-21T23:59:59Z") }, none), "before following began");
  assert.equal(clearOutVerdict({ ...row, firstAnalysed: new Date("2026-11-22T00:00:00Z") }, none), "remove");
});

test("the clear-out keeps a short video a report links to", () => {
  assert.equal(clearOutVerdict(row, new Set(["k3f9x2qm"])), "in a report");
});
