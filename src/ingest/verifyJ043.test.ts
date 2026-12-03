import { test } from "node:test";
import assert from "node:assert/strict";
import { newVideoVerdict, retryVerdict, mayRetry, videoLength } from "./length.js";

// Written from the J043 acceptance criteria.
const now = new Date("2026-12-04T12:00:00Z").getTime();
const ago = (h: number) => new Date(now - h * 3600_000);

test("criterion 1: the length comes from the service even when the watch page is walled", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("Sign in to confirm you're not a bot", { status: 200 })) as typeof fetch;
  try {
    assert.equal(await videoLength("abc", { fetchMetadata: async () => ({ durationSeconds: 600 }) }), 600);
    assert.equal(await videoLength("abc", { fetchMetadata: async () => { throw new Error("429"); } }), null);
  } finally {
    globalThis.fetch = real;
  }
});

test("criterion 5: under two minutes is passed over, exactly 2:00 is taken, Shorts passed over", () => {
  assert.equal(newVideoVerdict(false, 119, ago(1), now), "brief");
  assert.equal(newVideoVerdict(false, 120, ago(1), now), "take");
  assert.equal(newVideoVerdict(true, 600, ago(1), now), "short");
});

test("criterion 6: unknown length held under six hours, taken at six or more", () => {
  assert.equal(newVideoVerdict(false, null, ago(5.9), now), "unknown");
  assert.equal(newVideoVerdict(false, null, ago(6), now), "take");
  assert.equal(newVideoVerdict(false, null, ago(30), now), "take");
});

test("criterion 7: a failed video with no length is retried once six hours old, within limits", () => {
  assert.equal(retryVerdict(null, ago(2), now), "unknown");
  assert.equal(retryVerdict(null, ago(7), now), "retry");
  assert.equal(retryVerdict(90, ago(7), now), "brief");
  const base = { published: ago(7), lastTry: ago(3), tries: 2, tooLong: false };
  assert.equal(mayRetry(base, { limits: true }, now), true);
  assert.equal(mayRetry({ ...base, tries: 6 }, { limits: true }, now), false);
  assert.equal(mayRetry({ ...base, published: ago(60) }, { limits: true }, now), false);
  assert.equal(mayRetry({ ...base, published: ago(60), tries: 9 }, { limits: false }, now), true);
  assert.equal(mayRetry({ ...base, tooLong: true }, { limits: false }, now), false);
});
