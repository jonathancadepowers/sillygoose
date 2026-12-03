import { test } from "node:test";
import assert from "node:assert/strict";
import { HOLD_UNKNOWN_MS, holdsForLength, mayRetry, MOST_TRIES, newVideoVerdict, retryVerdict, videoLength } from "./length.js";
import { GAP_BEGAN, gapVideos } from "./gap.js";
import type { CheckEvent } from "../db/schema.js";

// Lengths learned where the site's server can learn them, and an unknown length that holds a video
// for six hours at most, from the card's acceptance criteria.

const now = new Date("2026-12-04T12:00:00Z").getTime();
const hoursAgo = (h: number) => new Date(now - h * 3600_000);

// The watch page, as YouTube answers it: `page` for the length it shows, or the sign-in wall.
function stubPage(page: string | null): () => void {
  const real = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(page ?? "<html>Sign in to confirm you're not a bot</html>", { status: 200 })) as typeof fetch;
  return () => {
    globalThis.fetch = real;
  };
}
const watchPage = (id: string, seconds: number) => `<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"${id}","lengthSeconds":"${seconds}"}};</script>`;
const service = (answer: number | null | Error) => ({
  asked: [] as string[],
  async fetchMetadata(id: string) {
    this.asked.push(id);
    if (answer instanceof Error) throw answer;
    return { durationSeconds: answer };
  },
});

test("the length comes from the transcript service, which answers from the server", async () => {
  const restore = stubPage(null);
  try {
    const s = service(1481);
    assert.equal(await videoLength("f-D4266zN_U", s), 1481);
    assert.deepEqual(s.asked, ["f-D4266zN_U"]);
    assert.equal(await videoLength("f-D4266zN_U", service(82)), 82);
  } finally {
    restore();
  }
});

test("when the service cannot say, the watch page stands in", async () => {
  const restore = stubPage(watchPage("abc123DEF45", 600));
  try {
    assert.equal(await videoLength("abc123DEF45", service(new Error("Supadata 429 rate limited"))), 600);
    assert.equal(await videoLength("abc123DEF45", service(null)), 600);
    // No service at all (no key, as in development).
    assert.equal(await videoLength("abc123DEF45", null), 600);
  } finally {
    restore();
  }
});

test("when neither will say (the sign-in wall), the length is not known", async () => {
  const restore = stubPage(null);
  try {
    assert.equal(await videoLength("abc123DEF45", service(new Error("down"))), null);
    assert.equal(await videoLength("abc123DEF45", null), null);
  } finally {
    restore();
  }
});

test("an unknown length holds a video for six hours, no longer", () => {
  assert.equal(HOLD_UNKNOWN_MS, 6 * 3600_000);
  assert.equal(holdsForLength(hoursAgo(0), now), true);
  assert.equal(holdsForLength(new Date(now - HOLD_UNKNOWN_MS + 1), now), true);
  assert.equal(holdsForLength(new Date(now - HOLD_UNKNOWN_MS), now), false);
  assert.equal(holdsForLength(hoursAgo(48), now), false);
});

test("a new video whose length cannot be learned: left under six hours old, queued at six hours or more", () => {
  assert.equal(newVideoVerdict(false, null, hoursAgo(1), now), "unknown");
  assert.equal(newVideoVerdict(false, null, hoursAgo(5.99), now), "unknown");
  assert.equal(newVideoVerdict(false, null, hoursAgo(6), now), "take");
  assert.equal(newVideoVerdict(false, null, hoursAgo(30), now), "take");
  assert.equal(newVideoVerdict(false, 0, hoursAgo(7), now), "take");
});

test("a new video under two minutes is passed over, and a Short too, however old", () => {
  assert.equal(newVideoVerdict(false, 82, hoursAgo(1), now), "brief");
  assert.equal(newVideoVerdict(false, 119, hoursAgo(30), now), "brief");
  assert.equal(newVideoVerdict(false, 120, hoursAgo(1), now), "take");
  assert.equal(newVideoVerdict(true, null, hoursAgo(30), now), "short");
  // Not sure whether it is a Short: the Shorts check is as before.
  assert.equal(newVideoVerdict(null, null, hoursAgo(30), now), "unsure");
});

test("a failed video whose length cannot be learned is tried again once it is six hours old", () => {
  assert.equal(retryVerdict(null, hoursAgo(3), now), "unknown");
  assert.equal(retryVerdict(null, hoursAgo(6), now), "retry");
  assert.equal(retryVerdict(0, hoursAgo(20), now), "retry");
  assert.equal(retryVerdict(1481, hoursAgo(1), now), "retry");
  // Under two minutes is still not tried again.
  assert.equal(retryVerdict(82, hoursAgo(20), now), "brief");
});

test("retries keep to their limits: two days, two hours apart, six tries, not over the length limit", () => {
  const v = { published: hoursAgo(10), lastTry: hoursAgo(3), tries: 2, tooLong: false };
  const limits = { limits: true };
  assert.equal(mayRetry(v, limits, now), true);
  assert.equal(mayRetry({ ...v, published: hoursAgo(48) }, limits, now), false);
  assert.equal(mayRetry({ ...v, lastTry: hoursAgo(1) }, limits, now), false);
  assert.equal(mayRetry({ ...v, tries: MOST_TRIES }, limits, now), false);
  assert.equal(mayRetry({ ...v, tooLong: true }, limits, now), false);
});

test("the catch-up lifts the two days, the gap and the six tries, but not the length limit", () => {
  const v = { published: hoursAgo(60), lastTry: hoursAgo(1), tries: MOST_TRIES, tooLong: false };
  assert.equal(mayRetry(v, { limits: false }, now), true);
  assert.equal(mayRetry({ ...v, tooLong: true }, { limits: false }, now), false);
});

const followed = [
  { id: "UC_every", name: "Every" },
  { id: "UC_dwarkesh", name: "Dwarkesh Patel" },
];
const event = (over: Partial<CheckEvent>): CheckEvent => ({ what: "unknown", channel: "Every", videoId: "AgxWVyVhDSI", title: "How to Get Your Team to Use AI", published: "2026-12-01T21:12:05.000Z", ...over });

test("the catch-up takes every video a look named since the gap began, and every failed one, once each", () => {
  const events: CheckEvent[] = [
    event({}),
    event({ what: "unsure", videoId: "7ld8XE-zrrQ", published: "2026-12-01T19:00:27.000Z" }),
    // Named by several looks: once.
    event({ what: "unknown" }),
    event({ what: "queued", channel: "Dwarkesh Patel", videoId: "f-D4266zN_U", title: "Mr. Amodei", published: "2026-12-02T19:25:15.000Z" }),
    // A channel that failed as a whole names no video.
    { what: "failed", channel: "Every", error: "the channel's feed answered 500" },
    // A channel no longer followed.
    event({ channel: "Gone", videoId: "zzzzzzzzzzz" }),
  ];
  const failed = [
    // Also named by a look: once.
    { videoId: "f-D4266zN_U", channelId: "UC_dwarkesh", publishedAt: new Date("2026-12-02T19:25:15Z"), title: "Mr. Amodei", at: new Date("2026-12-02T23:26:34Z") },
    { videoId: "GtCCv2s5TD4", channelId: "UC_every", publishedAt: null, title: null, at: new Date("2026-12-02T23:28:46Z") },
    { videoId: "yyyyyyyyyyy", channelId: "UC_gone", publishedAt: new Date("2026-12-02T20:00:00Z"), title: "x", at: new Date("2026-12-02T23:00:00Z") },
  ];
  const got = gapVideos(followed, events, failed);
  assert.deepEqual(
    got.map((g) => [g.video.videoId, g.channel.id]),
    [
      ["7ld8XE-zrrQ", "UC_every"],
      ["AgxWVyVhDSI", "UC_every"],
      ["f-D4266zN_U", "UC_dwarkesh"],
      ["GtCCv2s5TD4", "UC_every"],
    ],
  );
  // With no day of publishing stored, the day it failed stands in.
  assert.equal(got[3]!.video.published.toISOString(), "2026-12-02T23:28:46.000Z");
});

test("the gap began at noon Chicago on 2 December", () => {
  assert.equal(GAP_BEGAN.toISOString(), "2026-12-02T18:00:00.000Z");
  assert.equal(GAP_BEGAN.toLocaleString("en-US", { timeZone: "America/Chicago", hour: "numeric", day: "numeric", month: "short" }), "Dec 2, 12 PM");
});
