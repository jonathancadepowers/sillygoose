import { test } from "node:test";
import assert from "node:assert/strict";
import { clearOutVerdict, FOLLOWING_BEGAN, MIN_VIDEO_SECONDS, newVideoVerdict, parseLength, tooShort, type ShortRow } from "./length.js";

// A video published a moment ago: one whose length is not known still waits for the next look.
const fresh = new Date();

// The two-minute rule, from the card's acceptance criteria: a video the site finds itself is passed
// over when it is shorter than two minutes (exactly 2:00 is taken), a video whose length YouTube will
// not give waits for the next look, and the one-time clear-out removes only short videos the site
// found itself.

test("the line is at two minutes: 1:59 is short, 2:00 is not", () => {
  assert.equal(MIN_VIDEO_SECONDS, 120);
  assert.equal(tooShort(119), true);
  assert.equal(tooShort(45), true);
  assert.equal(tooShort(1), true);
  assert.equal(tooShort(120), false);
  assert.equal(tooShort(121), false);
  assert.equal(tooShort(3 * 3600), false);
});

test("a length that is not known is never called short", () => {
  assert.equal(tooShort(null), false);
  assert.equal(tooShort(undefined), false);
  assert.equal(tooShort(0), false);
});

test("a followed channel's new video: 1:59 is passed over, 2:00 is taken", () => {
  assert.equal(newVideoVerdict(false, 119, fresh), "brief");
  assert.equal(newVideoVerdict(false, 45, fresh), "brief");
  assert.equal(newVideoVerdict(false, 120, fresh), "take");
  assert.equal(newVideoVerdict(false, 2 * 3600, fresh), "take");
});

test("a new video whose length YouTube would not give is left for the next look while it is new", () => {
  assert.equal(newVideoVerdict(false, null, fresh), "unknown");
  assert.equal(newVideoVerdict(false, 0, fresh), "unknown");
});

test("Shorts are treated as before, whatever their length", () => {
  assert.equal(newVideoVerdict(true, 50, fresh), "short");
  assert.equal(newVideoVerdict(true, null, fresh), "short");
  assert.equal(newVideoVerdict(null, 300, fresh), "unsure");
  assert.equal(newVideoVerdict(null, null, fresh), "unsure");
});

const page = (id: string, seconds: string) => `"videoDetails":{"videoId":"${id}","title":"A talk","lengthSeconds":"${seconds}","keywords":[]}`;

test("the length is read from the video's own player details on its watch page", () => {
  assert.equal(parseLength(`<html><script>var ytInitialPlayerResponse = {${page("abc123DEF45", "119")}};</script></html>`, "abc123DEF45"), 119);
  assert.equal(parseLength(`<html>{${page("abc123DEF45", "3725")}}</html>`, "abc123DEF45"), 3725);
});

test("a suggested video's length on the same page is not taken for the video's own", () => {
  const html = `{"related":{${page("zzzzzzzzzzz", "45")}}} {${page("abc123DEF45", "600")}}`;
  assert.equal(parseLength(html, "abc123DEF45"), 600);
});

test("the page's duration stands in when the player details are missing", () => {
  assert.equal(parseLength(`<meta itemprop="duration" content="PT1M59S">`, "abc123DEF45"), 119);
  assert.equal(parseLength(`<meta itemprop="duration" content="PT2M0S">`, "abc123DEF45"), 120);
  assert.equal(parseLength(`<meta itemprop="duration" content="PT1H2M3S">`, "abc123DEF45"), 3723);
});

test("a page that does not say how long the video is gives no length", () => {
  assert.equal(parseLength("<html>Before you continue to YouTube</html>", "abc123DEF45"), null);
  assert.equal(parseLength("", "abc123DEF45"), null);
  // A stream still going, or a premiere not yet begun, reports 0: not a length.
  assert.equal(parseLength(`{${page("abc123DEF45", "0")}}`, "abc123DEF45"), null);
});

const after = new Date(FOLLOWING_BEGAN.getTime() + 3 * 86400_000);
const before = new Date(FOLLOWING_BEGAN.getTime() - 86400_000);
const row = (over: Partial<ShortRow>): ShortRow => ({ publicId: "abcd1234", seconds: 65, byPerson: false, firstAnalysed: after, ...over });
const none = new Set<string>();

test("the clear-out removes a short video the site found itself", () => {
  assert.equal(clearOutVerdict(row({}), none), "remove");
  assert.equal(clearOutVerdict(row({ seconds: 119 }), none), "remove");
  assert.equal(clearOutVerdict(row({ seconds: 1 }), none), "remove");
  // No run of it was asked for by a person, and none is from before the site followed channels.
  assert.equal(clearOutVerdict(row({ firstAnalysed: null }), none), "remove");
});

test("the clear-out keeps every video of two minutes or more", () => {
  assert.notEqual(clearOutVerdict(row({ seconds: 120 }), none), "remove");
  assert.notEqual(clearOutVerdict(row({ seconds: 4000 }), none), "remove");
});

test("the clear-out keeps a short video a person added", () => {
  assert.notEqual(clearOutVerdict(row({ byPerson: true }), none), "remove");
  // Everything first analysed before the site followed channels was pasted by someone.
  assert.notEqual(clearOutVerdict(row({ firstAnalysed: before }), none), "remove");
});

test("the clear-out leaves alone a video whose length is not known", () => {
  assert.notEqual(clearOutVerdict(row({ seconds: null }), none), "remove");
  assert.notEqual(clearOutVerdict(row({ seconds: 0 }), none), "remove");
});

test("the clear-out never removes a video the published report links to", () => {
  assert.notEqual(clearOutVerdict(row({ publicId: "inreport" }), new Set(["inreport"])), "remove");
});
